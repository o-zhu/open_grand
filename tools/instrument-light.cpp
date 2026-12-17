// Bake cosine-weighted neighbourhood visibility against the complete scale.
// Build with tools/instrument-bake.sh. The instrument itself needs no Embree.
#include <embree4/rtcore.h>
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <atomic>
#include <thread>
#include <vector>
#include <cstdint>
#include <stdexcept>
using namespace std;
struct Point {
    float x,y,z;
    Point operator+(Point p) const {return {x+p.x,y+p.y,z+p.z};}
    Point operator*(float f) const {return {x*f,y*f,z*f};}
    Point cross(Point p) const {return {y*p.z-z*p.y,z*p.x-x*p.z,x*p.y-y*p.x};}
    Point unit() const {return *this*(1/sqrtf(max(x*x+y*y+z*z,1e-18f)));}
};
struct Vertex { Point p,n; };
struct Tri { unsigned a,b,c; };
template<class F> void parallel(unsigned count, F fn) {
    atomic<unsigned> cursor{0};
    vector<thread> pool;
    for(int t=0; t<8; t++) pool.emplace_back([&]{
        for(;;) {
            unsigned at=cursor.fetch_add(192);
            if(at>=count)break;
            for(unsigned i=at; i<min(at+192,count);i++) fn(i);
        }
    });
    for(auto& t:pool)t.join();
}
int main(int argc,char** argv) {
    unsigned count[2];
    if(fread(count,4,2,stdin)!=2)return 1;
    vector<Vertex> vertices(count[0]);
    vector<Tri> triangles(count[1]);
    if(fread(vertices.data(),sizeof(Vertex),count[0],stdin)!=count[0]
       ||fread(triangles.data(),sizeof(Tri),count[1],stdin)!=count[1])return 1;
    // Allocate all shared geometry before handing its address to Embree.
    unsigned raised=0;
    if(argc==11){
        if(fread(&raised,4,1,stdin)!=1||!raised||raised>count[1])throw runtime_error("Invalid upper casting");
        triangles.resize(count[1]+raised);
        if(fread(triangles.data()+count[1],sizeof(Tri),raised,stdin)!=raised)return 1;
    }
    RTCDevice device=rtcNewDevice("threads=8");
    auto build=[&](size_t start,size_t length){
        if(!length||start+length>triangles.size())throw runtime_error("Invalid face range");
        RTCScene scene=rtcNewScene(device);
        // A miss on a shared edge leaves a dark speck on the Sitka panel.
        // Avoid tracing the regular receiver lattice through triangle cracks.
        rtcSetSceneFlags(scene,RTC_SCENE_FLAG_ROBUST);
        RTCGeometry g=rtcNewGeometry(device,RTC_GEOMETRY_TYPE_TRIANGLE);
        rtcSetSharedGeometryBuffer(g,RTC_BUFFER_TYPE_VERTEX,0,RTC_FORMAT_FLOAT3,vertices.data(),0,sizeof(Vertex),vertices.size());
        rtcSetSharedGeometryBuffer(g,RTC_BUFFER_TYPE_INDEX,0,RTC_FORMAT_UINT3,triangles.data()+start,0,sizeof(Tri),length);
        rtcCommitGeometry(g);rtcAttachGeometry(scene,g);rtcReleaseGeometry(g);rtcCommitScene(scene);
        if(rtcGetDeviceError(device)!=RTC_ERROR_NONE)throw runtime_error("Cannot build Embree scene");
        return scene;
    };
    const unsigned deskStart=argc==11?unsigned(atoi(argv[8])):count[1];
    const unsigned first=argc==11?unsigned(atoi(argv[9])):count[0];
    const unsigned last=argc==11?unsigned(atoi(argv[10])):count[0];
    if(first>last||last>count[0])throw runtime_error("Invalid music desk");
    RTCScene scene=build(0,deskStart);
    RTCScene full=argc==11?build(0,count[1]):nullptr;
    int samples=argc>1?atoi(argv[1]):96;
    vector<Point> directions(samples);
    for(int i=0;i<samples;i++) {
        float t=(i+.5f)/samples, angle=i*2.39996323f;
        directions[i]={sqrtf(t)*cosf(angle),sqrtf(t)*sinf(angle),sqrtf(1-t)};
    }
    auto visibility=[&](RTCScene bodies,Point p,Point n,bool receiver=false,float reach=.094f,bool iron=false,float ceiling=.972f) {
        Point u=n.cross(abs(n.x)>.9f?Point{0,0,1}:Point{1,0,0}).unit();
        Point v=n.cross(u);
        p=p+n*.000067f;
        float sum=0;
        int backs=0;
        for(auto h:directions){
            Point d=u*h.x+v*h.y+n*h.z;
            RTCRayHit ray{};
            ray.hit.geomID=RTC_INVALID_GEOMETRY_ID;
            ray.ray.org_x=p.x;ray.ray.org_y=p.y;ray.ray.org_z=p.z;
            ray.ray.dir_x=d.x;ray.ray.dir_y=d.y;ray.ray.dir_z=d.z;
            ray.ray.tnear=.000085f;ray.ray.tfar=.25f;ray.ray.mask=~0u;
            rtcIntersect1(bodies,&ray);
            float t=ray.ray.tfar;
            if(ray.hit.geomID==RTC_INVALID_GEOMETRY_ID)sum+=1;
            else {
                sum+=(t/(t+.034f))*1.135f;
                if(iron&&d.x*ray.hit.Ng_x+d.y*ray.hit.Ng_y+d.z*ray.hit.Ng_z>0)backs++;
            }
        }
        float access=sum/samples;
        if(receiver) {
            // Area light above and to the left, with softened edges at grazing
            // incidence. Stop above the iron, so removing the lid is reversible.
            float direct=0;
            for(int j=0;j<samples;j++) {
                Point h=directions[j];
                Point d=n.y<0 ? Point{.81f+.31f*h.x,-1.f,-.26f+.37f*h.y}.unit()
                              : Point{-.39f+.195f*h.x,1.f,.34f+.185f*h.y}.unit();
                RTCRay q{};
                q.org_x=p.x;q.org_y=p.y;q.org_z=p.z;
                q.dir_x=d.x;q.dir_y=d.y;q.dir_z=d.z;
                q.tnear=.000085f;q.tfar=n.y<0?reach:max(.011f,(ceiling-p.y)/d.y);q.mask=~0u;
                rtcOccluded1(bodies,&q);
                if(q.tfar>0.f)direct++;
            }
            access=.57f*access+.43f*direct/samples;
        }
        // Inside a second solid, most first intersections are exits.
        // Reserve zero for these rejected auxiliary plate samples.
        if(iron&&backs*4>samples)return uint8_t(0);
        return uint8_t(clamp(roundf(255*access),iron?1.f:0.f,255.f));
    };
    unsigned receivers=argc==3&&atoi(argv[2])>0?unsigned(atoi(argv[2])):count[0];
    if(receivers>count[0])throw runtime_error("Invalid receiver count");
    vector<uint8_t> shade(receivers);
    const unsigned pattern=argc==11?unsigned(atoi(argv[7])):receivers;
    if(pattern>receivers)throw runtime_error("Invalid plate receiver range");
    parallel(receivers,[&](int i){
        auto source=unsigned(i)>=first&&unsigned(i)<last?full:scene;
        shade[i]=visibility(source,vertices[i].p,vertices[i].n,argc==3&&vertices[i].n.y>.6f,.094f,unsigned(i)>=pattern);
    });
    if(full)rtcReleaseScene(full);
    fwrite(shade.data(),1,shade.size(),stdout);
    if(argc==3){rtcReleaseScene(scene);rtcReleaseDevice(device);return 0;}
    if(argc!=11)throw runtime_error("Expected panel, timber, bed, Sitka, iron and desk ranges");
    // A second scene for the soundboard on the bench. It has no braces,
    // plate, rim or crossblock, so those shadows must also leave the panel.
    RTCScene bench=build(0,atoi(argv[2])),frame=build(0,atoi(argv[4])),bed=build(0,atoi(argv[5]));
    unsigned size=atoi(argv[3]);
    if(size>count[0])throw runtime_error("Invalid board vertex range");
    parallel(size,[&](int i){
        const auto& v=vertices[i];
        shade[i]=visibility(bench,v.p,v.n);
    });
    fwrite(shade.data(),1,size,stdout);
    // Four receivers in separate planes for efficient compression. These
    // avoid interpolating over long, narrow extrusion triangles.
    constexpr int w=1536,h=896;
    // Measure the panel independently of its attachments. A sample
    // inside a glued joint sees the back of the wood, and its visibility
    // cannot be used to interpolate light on the exposed spruce.
    const int blank=atoi(argv[6]);
    RTCScene sitka=build(0,blank),wood=build(blank,atoi(argv[2])-blank);
    auto surface=[&](float x,float z,float sign,Point& p){
        RTCRayHit q{};
        q.hit.geomID=RTC_INVALID_GEOMETRY_ID;
        q.ray.org_x=x;q.ray.org_y=sign>0?.845f:.83f;q.ray.org_z=z;
        q.ray.dir_y=-sign;q.ray.tnear=0;q.ray.tfar=.007f;q.ray.mask=~0u;
        rtcIntersect1(sitka,&q);
        if(q.hit.geomID==RTC_INVALID_GEOMETRY_ID)return false;
        p={x,q.ray.org_y-sign*q.ray.tfar,z};
        RTCRay r{};
        r.org_x=x;r.org_y=p.y-sign*.00085f;r.org_z=z;
        r.dir_y=sign;r.tfar=.00104f;r.mask=~0u;
        rtcOccluded1(wood,&r);
        return r.tfar>=0;
    };
    // Extend the edge illumination under the contact patch. Use a separate
    // valid bit so a glint or a true black shadow is never treated as a hole.
    auto pad=[&](uint8_t* field,vector<uint8_t>& valid){
        for(int pass=1;pass<=3;pass++){
            for(int i=w+1;i<w*(h-1)-1;i++){
                if(valid[i]||i%w==0||i%w==w-1)continue;
                int sum=0,weight=0;
                for(int j=-1;j<=1;j++)for(int k=-1;k<=1;k++){
                    int at=i+w*j+k;
                    if(!valid[at]||valid[at]>pass)continue;
                    int tap=(k&&j)?1:2;
                    sum+=field[at]*tap;weight+=tap;
                }
                if(weight){
                    field[i]=(sum+weight/2)/weight;
                    valid[i]=pass+1;
                }
            }
        }
    };
    vector<uint8_t> above(w*h),below(w*h),freeTop(w*h),ambient(w*h*4);
    const auto pinBed=[](float x,float z){
        const float t=clamp((z+.389f)/.035f,0.f,1.f);
        return x<.456f?.866f-.003f*t*t*(3-2*t):.863f;
    };
    parallel(w*h,[&](int i){
        float x=.236f+((i%w)+.5f)*.0016f, z=-.7168f+((i/w)+.5f)*.0016f;
        float k=clamp((x-.484f)/.188f,0.f,1.f);
        float y=.8161f+.0468f*k*k*(3-2*k);
        Point n=Point{-6*.0468f*k*(1-k)/.188f,1,0}.unit();
        if(x<.565f) {
            n={0,1,0};
            y=pinBed(x,z);
        }
        // Obtain the real surface height locally to account for interpolation.
        RTCRayHit hit{};
        hit.hit.geomID=RTC_INVALID_GEOMETRY_ID;
        hit.ray.org_x=x;hit.ray.org_y=y+.0015f;hit.ray.org_z=z;
        hit.ray.dir_y=-1;hit.ray.tnear=.000001f;
        hit.ray.tfar=.003f;hit.ray.mask=~0u;
        rtcIntersect1(scene,&hit);
        ambient[i]=hit.hit.geomID==RTC_INVALID_GEOMETRY_ID?128:
           visibility(scene,{x,hit.ray.org_y-hit.ray.tfar,z},n,true);
        Point p;
        above[i]=surface(x,z,1,p);
        ambient[i+w*h]=above[i]?visibility(scene,p,{0,1,0},true):128;
        below[i]=surface(x,z,-1,p);
        ambient[i+2*w*h]=below[i]?visibility(bench,p,{0,-1,0},true):128;
        // A lower raking light on the tuning pins. The last channel
        // uses a local projection of each bed, 0.375 mm per row.
        const float a=.236f+((i/w)+.5f)*.000375f;
        const float b=-.7168f+((i%w)+.5f)*(1.4336f/w);
        const float level=pinBed(a,b);
        const int taps=min(samples,144);
        int light=0;
        for(int j=0;j<taps;j++){
            Point h=directions[j*samples/taps];
            Point d=Point{.647f+.41f*h.x,1.f,-.45f+.37f*h.y}.unit();
            RTCRay q{};
            q.org_x=a;q.org_y=level+.000065f;q.org_z=b;
            q.dir_x=d.x;q.dir_y=d.y;q.dir_z=d.z;
            q.tnear=.000085f;q.tfar=.097f;q.mask=~0u;
            rtcOccluded1(scene,&q);
            light+=q.tfar>0.f;
        }
        ambient[i+3*w*h]=uint8_t((255*light+taps/2)/taps);
    });
    pad(ambient.data()+w*h,above);
    pad(ambient.data()+w*h*2,below);
    fwrite(ambient.data(),1,ambient.size(),stdout);
    // The shanks, fallboard and harp leave with their shadows. Use a
    // second projection for the exposed surfaces. Left and right of
    // the belly rail the first plane faces opposite directions. The
    // second holds the bare crowned top with both bridges still glued.
    // Precompute the real intersections rather than assuming a box.
    // The underside on the bench only sees its own ribs. In the assembled
    // instrument the spruce faces five beams roughly 100 mm away.
    // The lower plate stays in shadow under the raised iron. Sample
    // the web, hitch ledges and tail arch in a second projection.
    RTCScene upper=build(count[1],raised);
    vector<uint8_t> timber(w*h*4,255),bare(w*h),installed(w*h),crown(w*h);
    parallel(w*h,[&](int i){
        float x=((i%w)+.5f)*.0018f,z=-.7168f+((i/w)+.5f)*.0016f;
        auto probe=[&](RTCScene scene,float y,float sign,float range){
            RTCRayHit q{};
            q.hit.geomID=RTC_INVALID_GEOMETRY_ID;
            q.ray.org_x=x;q.ray.org_y=y;q.ray.org_z=z;
            q.ray.dir_y=-sign;q.ray.tnear=.000001f;q.ray.tfar=range;q.ray.mask=~0u;
            rtcIntersect1(scene,&q);
            if(q.hit.geomID==RTC_INVALID_GEOMETRY_ID)return;
            Point p={x,y-sign*q.ray.tfar,z};
            // Ignore the reverse face of a cover and leave a gutter
            // on the roll where the adjoining timber takes over.
            if(sign<0){
                if(q.hit.Ng_y>0||abs(p.y-y-.0004f)>.000085f)return;
                RTCRay r{};
                r.org_x=x;r.org_y=y;r.org_z=z;r.dir_y=-1;
                r.tfar=.023f;r.mask=~0u;
                rtcOccluded1(scene,&r);
                if(r.tfar<0)return;
            }
            bare[i]=1;
            timber[i]=visibility(scene,p,{0,sign,0},true);
        };
        if(x<.815f)probe(bed,.6793f,1,.00055f);
        else probe(frame,x<.897f?.6236f:.6516f,-1,.00065f);
        Point p;
        if(x>.563f&&surface(x,z,1,p)){
            freeTop[i]=1;
            timber[i+w*h]=visibility(bench,p,{0,1,0},true);
        }
        if(x>.563f&&surface(x,z,-1,p)){
            installed[i]=1;
            timber[i+2*w*h]=visibility(frame,p,{0,-1,0},true,.242f);
        }
        RTCRayHit top{};
        top.hit.geomID=RTC_INVALID_GEOMETRY_ID;
        top.ray.org_x=x;top.ray.org_y=1.f;top.ray.org_z=z;
        top.ray.dir_y=-1;top.ray.tfar=.2f;top.ray.mask=~0u;
        rtcIntersect1(upper,&top);
        if(top.hit.geomID!=RTC_INVALID_GEOMETRY_ID){
            Point n=Point{top.hit.Ng_x,top.hit.Ng_y,top.hit.Ng_z}.unit();
            if(n.y>.52f){
                crown[i]=1;
                timber[i+3*w*h]=visibility(scene,{x,1.f-top.ray.tfar,z},n,true);
            }
        }
    });
    pad(timber.data(),bare);
    pad(timber.data()+w*h,freeTop);
    pad(timber.data()+2*w*h,installed);
    pad(timber.data()+3*w*h,crown);
    // The first 560 mm of both soundboard channels lie in front of the
    // board. Reuse that empty strip for the light through the iron onto
    // the removable action. Two elevations bracket the shanks and the
    // hammer crowns. Do this after padding and keep a gutter for mips.
    parallel(260*h,[&](int j){
        int i=(j/260)*w+j%260;
        float x=.2925f+float((j%260)+.5f)*.0018f;
        float z=-.7168f+float((j/260)+.5f)*.0016f;
        timber[i+w*h]=visibility(scene,{x,.794f,z},{0,1,0},true);
        timber[i+2*w*h]=visibility(scene,{x,.841f,z},{0,1,0},true);
    });
    rtcReleaseScene(upper);
    rtcReleaseScene(wood);rtcReleaseScene(sitka);
    fwrite(timber.data(),1,timber.size(),stdout);
    rtcReleaseScene(frame);rtcReleaseScene(bed);
    // Evaluate a continuous light trace on the round crown of every
    // speaking wire. Sample along the real oblique course, so the bass
    // can cast shadows on the steel and the bars can shade both.
    unsigned grid[2];
    if(fread(grid,4,2,stdin)!=2||grid[0]<2||grid[0]>4096||grid[1]!=243)
        throw runtime_error("Invalid string grid");
    float ends[2];
    if(fread(ends,4,2,stdin)!=2)return 1;
    struct Span { Point a,b; float radius,wound; };
    vector<Span> wires(grid[1]);
    if(fread(wires.data(),sizeof(Span),wires.size(),stdin)!=wires.size())return 1;
    vector<uint8_t> trace(grid[0]*grid[1]);
    parallel(grid[1],[&](int i){
        const auto& s=wires[i];
        Point axis=s.b+s.a*(-1);
        float length=sqrtf(axis.x*axis.x+axis.y*axis.y+axis.z*axis.z);
        for(unsigned j=0;j<grid[0];j++){
            float t=(j+.5f)/grid[0];
            float r=t*length>ends[0]&&(1-t)*length>ends[1]?max(s.wound,s.radius):s.radius;
            auto p=s.a+axis*t+Point{0,r,0};
            trace[i*grid[0]+j]=visibility(scene,p,{0,1,0},true);
        }
    });
    fwrite(trace.data(),1,trace.size(),stdout);
    // Light intercepted by the detachable carriage, including the angled
    // leaf above the rim. Each slice sees the same broad source as the
    // iron, but from a different height on the pins, plate or wires.
    RTCScene desk=build(deskStart,count[1]-deskStart);
    constexpr unsigned dx=128,dz=256,dy=12;
    vector<uint8_t> volume(dx*dz*dy);
    parallel(volume.size(),[&](unsigned i){
        Point p={.16f+((i%dx)+.5f)*(.80f/dx),.78f+((i/(dx*dz))+.5f)*(.18f/dy),
            -.72f+(((i/dx)%dz)+.5f)*(1.44f/dz)};
        volume[i]=visibility(desk,p,{0,1,0},true,.094f,false,1.24f);
    });
    fwrite(volume.data(),1,volume.size(),stdout);
    rtcReleaseScene(desk);
    rtcReleaseScene(bench);rtcReleaseScene(scene);rtcReleaseDevice(device);
}
