// Offline AUv2 integration and timing test. No MIDI or audio devices are opened.
#include <AudioToolbox/AudioToolbox.h>
#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <numeric>
#include <vector>

using namespace std;
static void require(bool ok, const char* what) {
    if (!ok) { fprintf(stderr, "FAIL %s\n", what); exit(1); }
}
static void check(OSStatus status, const char* what) {
    if (status) { fprintf(stderr, "FAIL %s (%d)\n", what, int(status)); exit(1); }
}
struct Event { int frame, code, key, value; };
using Events = vector<Event>;

// Register the bundle under test in this process only. Never substitute a
// different installed version, or disturb a running DAW or the system cache.
static AudioComponent testComponent;
static void registerBundle(const char* path) {
    auto url = CFURLCreateFromFileSystemRepresentation(nullptr, (const UInt8*)path, strlen(path), true);
    require(url, "component URL");
    auto bundle = CFBundleCreate(nullptr, url);
    CFRelease(url);
    require(bundle && CFBundleLoadExecutable(bundle), "load .component bundle");
    auto symbol = CFBundleGetFunctionPointerForName(bundle, CFSTR("Open_GrandAUFactory"));
    require(symbol, "Open Grand factory");
    AudioComponentDescription desc{kAudioUnitType_MusicDevice, 'Ogpn', 'OZhu', 0, 0};
    testComponent = AudioComponentRegister(&desc, CFSTR("Open Grand: Test"), 0x00000200,
                                          reinterpret_cast<AudioComponentFactoryFunction>(symbol));
    require(testComponent, "register test component");
    // Keep the bundle and its factory alive for the duration of this host.
}

struct Instrument {
    AudioUnit unit{};
    AudioStreamBasicDescription format{};
    double latency{};
    Instrument(int hz, UInt32 frames) {
        AudioComponentDescription desc{kAudioUnitType_MusicDevice,'Ogpn','OZhu',0,0};
        auto component = testComponent ? testComponent : AudioComponentFindNext(nullptr, &desc);
        require(component, "Open Grand aumu Ogpn OZhu unavailable. Install the .component first.");
        check(AudioComponentInstanceNew(component, &unit), "instantiate");
        format = {double(hz), kAudioFormatLinearPCM,
                  kAudioFormatFlagsNativeFloatPacked | kAudioFormatFlagIsNonInterleaved,
                  4,1,4,2,32,0};
        check(AudioUnitSetProperty(unit,kAudioUnitProperty_StreamFormat,kAudioUnitScope_Output,
                                   0,&format,sizeof format), "set stereo float format");
        check(AudioUnitSetProperty(unit,kAudioUnitProperty_MaximumFramesPerSlice,kAudioUnitScope_Global,
                                   0,&frames,sizeof frames), "set block size");
        check(AudioUnitInitialize(unit), "initialize");
        UInt32 size = sizeof latency;
        check(AudioUnitGetProperty(unit,kAudioUnitProperty_Latency,kAudioUnitScope_Global,
                                   0,&latency,&size), "get latency");
    }
    ~Instrument() { AudioUnitUninitialize(unit); AudioComponentInstanceDispose(unit); }
};

struct Stereo {
    vector<float> l,r;
    explicit Stereo(int n): l(n),r(n) {}
    int onset() const {
        for (int i=0;i<int(l.size());++i)
            if (max(abs(l[i]),abs(r[i])) > 1e-6f) return i;
        return -1;
    }
    void validate() const {
        double a=0,b=0,d=0,peak=0;
        for (size_t i=0;i<l.size();++i) {
            double x=l[i],y=r[i];
            require(isfinite(x)&&isfinite(y),"non-finite output");
            peak=max({peak,abs(x),abs(y)});
            a+=x*x; b+=y*y; d+=(x-y)*(x-y);
        }
        require(min(a,b)>1e-8*l.size() && d>1e-7*(a+b),"missing stereo signal");
        require(peak<=1.0,"clipping");
        printf("peak %5.1f dBFS, RMS %5.1f dBFS\n",20*log10(peak),10*log10((a+b)/(2*l.size())));
    }
    void write(const char* path,int hz) const {
        auto url=CFURLCreateFromFileSystemRepresentation(nullptr,(const UInt8*)path,strlen(path),false);
        require(url,"output path");
        AudioStreamBasicDescription dst{double(hz),kAudioFormatLinearPCM,
            kAudioFormatFlagIsSignedInteger|kAudioFormatFlagIsPacked,6,1,6,2,24,0};
        ExtAudioFileRef file{};
        check(ExtAudioFileCreateWithURL(url,kAudioFileWAVEType,&dst,nullptr,kAudioFileFlags_EraseFile,&file),"create WAV");
        CFRelease(url);
        AudioStreamBasicDescription src{double(hz),kAudioFormatLinearPCM,
            kAudioFormatFlagsNativeFloatPacked,8,1,8,2,32,0};
        check(ExtAudioFileSetProperty(file,kExtAudioFileProperty_ClientDataFormat,sizeof src,&src),"set WAV input");
        vector<float> samples(l.size()*2);
        for (size_t i=0;i<l.size();++i) { samples[2*i]=l[i]; samples[2*i+1]=r[i]; }
        AudioBufferList data{1,{{2,UInt32(samples.size()*4),samples.data()}}};
        check(ExtAudioFileWrite(file,UInt32(l.size()),&data),"write WAV");
        check(ExtAudioFileDispose(file),"close WAV");
    }
};

static Stereo render(int hz,int block,int total,Events events,double activeSeconds=0) {
    Instrument piano(hz,block);
    require(piano.latency==0,"AU declares extra latency");
    stable_sort(events.begin(),events.end(),[](auto a,auto b){return a.frame<b.frame;});
    auto next=events.begin();
    Stereo out(total);
    vector<double> timings;
    timings.reserve(total/block+1);
    alignas(AudioBufferList) unsigned char storage[offsetof(AudioBufferList,mBuffers)+2*sizeof(AudioBuffer)]{};
    auto buffers=reinterpret_cast<AudioBufferList*>(storage);
    for (int pos=0;pos<total;pos+=block) {
        const int n=min(block,total-pos);
        buffers->mNumberBuffers=2;
        buffers->mBuffers[0]={1,UInt32(n*4),out.l.data()+pos};
        buffers->mBuffers[1]={1,UInt32(n*4),out.r.data()+pos};
        AudioTimeStamp ts{};
        ts.mFlags=kAudioTimeStampSampleTimeValid;
        ts.mSampleTime=pos;
        AudioUnitRenderActionFlags flags=0;
        auto t=chrono::steady_clock::now();
        while (next!=events.end() && next->frame<pos+n) {
            check(MusicDeviceMIDIEvent(piano.unit,next->code,next->key,next->value,next->frame-pos),"MIDI");
            ++next;
        }
        check(AudioUnitRender(piano.unit,&flags,&ts,0,n,buffers),"render");
        double us=chrono::duration<double,micro>(chrono::steady_clock::now()-t).count();
        if (pos<hz*activeSeconds) timings.push_back(us);
        for (int channel=0;channel<2;++channel) {
            auto dst=(channel?out.r:out.l).data()+pos;
            auto src=buffers->mBuffers[channel].mData;
            if (flags&kAudioUnitRenderAction_OutputIsSilence) fill_n(dst,n,0.f);
            else if (src!=dst) { require(src,"empty channel"); memcpy(dst,src,n*4); }
        }
    }
    require(next==events.end(),"event after end");
    if (!timings.empty()) {
        sort(timings.begin(),timings.end());
        double budget=1.e6*block/hz;
        double mean=accumulate(timings.begin(),timings.end(),0.)/timings.size();
        printf("%d Hz %3d frames | budget %6.1f us, mean %6.1f us (%4.1f%%), p99 %6.1f us, max %7.1f us, over %td/%zu | ",
               hz,block,budget,mean,100*mean/budget,timings[timings.size()*99/100],timings.back(),
               timings.end()-upper_bound(timings.begin(),timings.end(),budget),timings.size());
        out.validate();
    }
    return out;
}

// Afterlight. Broken ninths in 6/8, with a singing upper voice and repedalling.
static Events score(int hz) {
    Events events;
    auto at=[&](double s){return int(lround(hz*s));};
    auto note=[&](double s,int k,int v,double dur){
        events.push_back({at(s),0x90,k,v}); events.push_back({at(s+dur),0x80,k,0});
    };
    int chords[][8]={{38,45,52,53,57,60,76,81},{34,41,48,53,57,62,77,74},
                     {41,48,55,57,60,64,72,76},{36,43,50,55,60,64,79,84},
                     {31,38,45,50,58,65,82,81},{33,40,47,55,61,64,79,76},
                     {34,41,48,53,57,62,77,72},{38,45,52,53,57,62,74,76}};
    constexpr double bar=2.0;
    for (int i=0;i<8;++i) {
        auto& c=chords[i];
        double t=i*bar;
        events.push_back({at(t+.042),0xb0,64,127});
        int drive[]={0,-4,3,8,12,6,-2,-9};
        for (int j=0;j<6;++j) {
            note(t+j*bar/6+.003*(j%3),c[j],(j==0?63:50)+drive[i]-j,.46);
            if (i>=3 && i<=5) note(t+j*bar/6+.17,c[j]+12,42+drive[i],.14);
        }
        note(t+.012,c[6],76+drive[i],.91);
        note(t+1.015,c[7],71+drive[i],.79);
        if (i==7) note(t+1.52,81,49,1.4);
        events.push_back({at(t+(i==7?3.25:1.992)),0xb0,64,0});
    }
    return events;
}

int main(int argc,char** argv) {
    require(argc==2 || argc==3,"pass WAV output path and optionally a .component path");
    if(argc==3) registerBundle(argv[2]);
    auto probe=[](int offset){
        auto result=render(48000,64,4800,{{128+offset,0x90,60,96}});
        int first=result.onset();
        require(first>=128+offset,"missing note or early onset");
        return first-128-offset;
    };
    int delay=probe(0);
    require(delay==probe(37),"MIDI offset not preserved");
    printf("AU latency 0, MIDI offset +37 verified, C4 v96 first signal above -120 dBFS at %d frames (%.3f ms)\n",
           delay,delay/48.);
    puts("Offline wall time for MIDI submission and AU render over 16 musical seconds, excluding tail");
    for (auto [hz,block]: {pair{48000,64},pair{44100,128},pair{48000,32},pair{96000,128}}) {
        auto out=render(hz,block,hz*22,score(hz),16);
        if (hz==48000 && block==64) out.write(argv[1],hz);
    }
    puts("Heavy pedal test, 32 distinct notes played twice (4 s, no pedal lift until the end)");
    Events stress{{0,0xb0,64,127}};
    for (int i=0;i<64;++i) {
        constexpr int pitch[]={0,2,4,5,7,9,10,11};
        int frame=i*3000+11,key=36+12*((i/8)%4)+pitch[i%8];
        stress.push_back({frame,0x90,key,72});
        stress.push_back({frame+7200,0x80,key,0});
    }
    stress.push_back({192000,0xb0,64,0});
    render(48000,64,240000,stress,4);
    puts("All 88 keys at once, held for one second, then released");
    Events cluster;
    for(int key=21;key<=108;key++){
        cluster.push_back({0,0x90,key,106});
        cluster.push_back({48000,0x80,key,0});
    }
    render(48000,32,96000,cluster,1);
    printf("PASS %s\n",argv[1]);
}
