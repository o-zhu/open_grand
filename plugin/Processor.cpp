#include <juce_audio_utils/juce_audio_utils.h>
#include "BinaryData.h"
#include "Lune.inc"

class Processor final : public juce::AudioProcessor, private juce::MidiKeyboardState::Listener {
    using Layout = juce::AudioProcessorValueTreeState::ParameterLayout;
    static Layout parameters() {
        Layout result;
        auto add = [&](const char* id, const char* name, float lo, float hi, float initial, const char* unit) {
            result.add(std::make_unique<juce::AudioParameterFloat>(juce::ParameterID{id,1},name,
                juce::NormalisableRange<float>(lo,hi,0.01f),initial,
                juce::AudioParameterFloatAttributes{}.withLabel(unit)));
        };
        add("gain","Output",-36,12,0,"dB");
        add("tone","Voicing",-1,1,0,"");
        add("room","Concert room",0,100,100,"%");
        add("width","Stereo width",0,150,100,"%");
        add("pedal","Sustain depth",0,100,10,"%");
        result.add(std::make_unique<juce::AudioParameterChoice>(juce::ParameterID{"touch",1},
            "Touch",juce::StringArray{"Balanced","Gentle","Linear","Original"},0));
        result.add(std::make_unique<juce::AudioParameterChoice>(juce::ParameterID{"cpu",2},
            "CPU Mode",juce::StringArray{"Eco","Balanced","Full"},1));
        return result;
    }
public:
    juce::AudioProcessorValueTreeState state{*this,nullptr,"OpenGrand",parameters()};
    juce::MidiKeyboardState keys;
    std::atomic<float> peak{0};
    void panic() { stop.store(true); }
    bool held(int key) const { return display[key].load(std::memory_order_relaxed); }

    Processor() : AudioProcessor(BusesProperties().withOutput("Piano",juce::AudioChannelSet::stereo(),true)) {
        static_assert(sizeof(Lune::Model)==BinaryData::lune_binSize);
        std::memcpy(p->params(),BinaryData::lune_bin,sizeof(Lune::Model));
        keys.addListener(this);
    }
    ~Processor() override { keys.removeListener(this); }
    const juce::String getName() const override { return "Open Grand"; }
    bool acceptsMidi() const override { return true; }
    bool producesMidi() const override { return false; }
    bool isMidiEffect() const override { return false; }
    bool hasEditor() const override { return true; }
    juce::AudioProcessorEditor* createEditor() override;
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram(int) override {}
    const juce::String getProgramName(int) override { return {}; }
    void changeProgramName(int,const juce::String&) override {}
    double getTailLengthSeconds() const override { return 40; }
    bool isBusesLayoutSupported(const BusesLayout& b) const override {
        return b.getMainOutputChannelSet()==juce::AudioChannelSet::stereo();
    }
    void getStateInformation(juce::MemoryBlock& data) override {
        if(auto x=state.copyState().createXml()) copyXmlToBinary(*x,data);
    }
    void setStateInformation(const void* data,int size) override {
        if(auto x=getXmlFromBinary(data,size); x && x->hasTagName("OpenGrand")) {
            auto tree=juce::ValueTree::fromXml(*x);
            bool hasCpu=false;
            for(int i=0;i<tree.getNumChildren();++i) {
                auto child=tree.getChild(i);
                if(child.hasType("PARAM") && child.getProperty("id").toString()=="cpu") {
                    hasCpu=true;
                    break;
                }
            }
            if(!hasCpu) {
                juce::ValueTree cpuParam("PARAM");
                cpuParam.setProperty("id","cpu",nullptr);
                cpuParam.setProperty("value",2.0f,nullptr);
                tree.appendChild(cpuParam,nullptr);
            }
            state.replaceState(tree);
        }
    }
    void prepareToPlay(double sr,int) override {
        rate=juce::jlimit(8000,192000,juce::roundToInt(sr));
        p->init(rate);
        p->setCpuMode(juce::roundToInt(cpuMode->load()));
        slew=1-std::exp(-1.f/(.008f*rate));
        gain=juce::Decibels::decibelsToGain(volume->load());
        width=spread->load()*.01f;
        mix=space->load()*.01f;
        reset();
    }
    void releaseResources() override {}
    void reset() override {
        p->reset();
        owners.fill(0);
        for(auto& d:display) d.store(false,std::memory_order_relaxed);
        sustain=0;
        lastPedal=-1;
        sleeping=true;
        silent=0;
        peak.store(0);
    }
    void processBlock(juce::AudioBuffer<float>& buffer,juce::MidiBuffer& midi) override {
        juce::ScopedNoDenormals guard;
        if(stop.exchange(false)) {
            reset();
            queue.finishedRead(queue.getNumReady());
        }
        targetGain=juce::Decibels::decibelsToGain(volume->load());
        targetWidth=spread->load()*.01f;
        targetMix=space->load()*.01f;
        p->colour=22*tone->load();
        p->setCpuMode(juce::roundToInt(cpuMode->load()));
        updatePedal();
        int start1,n1,start2,n2;
        queue.prepareToRead(queue.getNumReady(),start1,n1,start2,n2);
        for(int i=0;i<n1+n2;i++) {
            auto e=events[i<n1?start1+i:start2+i-n1];
            note(e.key,e.velocity,1u<<16);
        }
        queue.finishedRead(n1+n2);
        float level=0;
        int pos=0;
        for(auto meta:midi) {
            if(meta.numBytes!=3) continue;
            int type=meta.data[0]&0xf0;
            if(type!=0x80 && type!=0x90 && type!=0xb0) continue;
            int end=juce::jlimit(pos,buffer.getNumSamples(),meta.samplePosition);
            render(buffer,pos,end,level);
            pos=end;
            int k=meta.data[1]&127,v=meta.data[2]&127;
            if(type==0xb0) controller(k,v,1u<<(meta.data[0]&15));
            else note(k,type==0x90?v:0,1u<<(meta.data[0]&15));
        }
        midi.clear();
        render(buffer,pos,buffer.getNumSamples(),level);
        auto meter=std::max(level,peak.load()*std::exp(-float(buffer.getNumSamples())/(.26f*rate)));
        peak.store(meter<.0001f?0.f:meter);
    }
private:
    std::unique_ptr<Lune> p=std::make_unique<Lune>();
    std::atomic<float> *volume=state.getRawParameterValue("gain"), *tone=state.getRawParameterValue("tone"),
        *space=state.getRawParameterValue("room"), *spread=state.getRawParameterValue("width"),
        *depth=state.getRawParameterValue("pedal"), *touch=state.getRawParameterValue("touch"),
        *cpuMode=state.getRawParameterValue("cpu");
    std::array<std::atomic<bool>,128> display{};
    std::array<unsigned,128> owners{};
    std::atomic<bool> stop{false};
    struct Key { int key,velocity; };
    Key events[256];
    juce::AbstractFifo queue{256};
    int rate=48000,silent=0;
    bool sleeping=true;
    float gain=1,width=1,mix=1,slew=0,targetGain=1,targetWidth=1,targetMix=1,sustain=0,lastPedal=-1;

    void enqueue(int ch,int k,int v) {
        if(ch!=1) return;
        auto slot=queue.write(1);
        if(slot.blockSize1) events[slot.startIndex1]={k,v};
        else stop.store(true);
    }
    void handleNoteOn(juce::MidiKeyboardState*,int ch,int k,float v) override {
        enqueue(ch,k,juce::jlimit(1,127,juce::roundToInt(v*127)));
    }
    void handleNoteOff(juce::MidiKeyboardState*,int ch,int k,float) override { enqueue(ch,k,0); }
    void note(int k,int v,unsigned source) {
        if(k<21 || k>108) return;
        auto& mask=owners[k];
        if(v) {
            mask|=source;
            auto mode=juce::roundToInt(touch->load());
            float x=(v-1)/126.f;
            v=juce::roundToInt(v-4*(mode==0?9:mode==1?18:0)*x*(1-x));
            p->event(mode==3?1:4,k,v);
            sleeping=false;
            silent=0;
        } else if((mask&source) && !(mask&=~source)) p->event(2,k,0);
        display[k].store((mask&65535)!=0,std::memory_order_relaxed);
    }
    void updatePedal() {
        float value=std::max(sustain,depth->load()*.01f);
        if(value!=lastPedal) p->event(3,64,lastPedal=value);
    }
    void controller(int k,int v,unsigned source) {
        switch(k) {
            case 64: sustain=v/127.f; updatePedal(); break;
            case 66: p->event(3,66,v>=64); break;
            case 67: p->event(3,67,v/127.f); break;
            case 120: reset(); updatePedal(); break;
            case 121: sustain=0; updatePedal(); p->event(3,66,0); p->event(3,67,0); break;
            case 123: for(int i=21;i<=108;i++) note(i,0,source); break;
        }
    }
    void render(juce::AudioBuffer<float>& b,int pos,int end,float& level) {
        while(pos<end) {
            if(sleeping) {
                b.clear(pos,end-pos);
                gain=targetGain; width=targetWidth; mix=targetMix;
                return;
            }
            int n=std::min(128,end-pos);
            mix+=(targetMix-mix)*(1-std::exp(-float(n)/(.025f*rate)));
            if(std::abs(targetMix-mix)<.00001f) mix=targetMix;
            // The dry path bypasses all room computation. Clear stale history
            // once on exit, so re-enabling the room never revives an old tail.
            if(mix==0 && p->concert) p->space(0);
            else if(mix>0) p->concert=1;
            p->wet=std::min(1.f,mix/.38f);
            p->echo=std::max(0.f,mix-.38f)*.45f;
            auto* audio=p->render(n);
            auto* l=b.getWritePointer(0,pos);
            auto* r=b.getWritePointer(1,pos);
            float magnitude=0;
            for(int i=0;i<n;i++) {
                gain+=(targetGain-gain)*slew;
                width+=(targetWidth-width)*slew;
                float mid=.5f*(audio[2*i]+audio[2*i+1]),side=.5f*width*(audio[2*i]-audio[2*i+1]);
                float a=mid+side,c=mid-side;
                float raw=std::max(std::abs(a),std::abs(c));
                magnitude=std::max(magnitude,raw);
                float m=gain*raw,g=gain;
                if(m>.9f) {
                    float excess=m-.9f,u=excess/.085f;
                    m=.9f+excess/std::sqrt(1+u*u);
                    g=m/raw;
                }
                l[i]=a*g; r[i]=c*g;
                level=std::max(level,m);
            }
            pos+=n;
            silent=magnitude<1e-7f?silent+n:0;
            if(silent>rate/2 && !p->ringing()) sleeping=true;
        }
    }
};

#include "Editor.h"
juce::AudioProcessorEditor* Processor::createEditor() { return new GrandEditor(*this); }
juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new Processor(); }
