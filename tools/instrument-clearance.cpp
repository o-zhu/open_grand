// Sample the moving action against the stationary instrument by casting
// each unique triangle edge against a bounding volume hierarchy.
#include <embree4/rtcore.h>
#include <vector>
#include <cstdio>
#include <cmath>
#include <algorithm>
#include <stdexcept>
#include <unordered_set>
#include <map>
#include <tuple>
#include <array>
using namespace std;
using U=uint32_t;
struct V { float x,y,z; };
struct T { U a,b,c; };
template<class X> vector<X> readList() {
    U n;
    if(fread(&n,4,1,stdin)!=1) throw runtime_error("missing buffer");
    vector<X> out(n);
    if(fread(out.data(),sizeof(X),n,stdin)!=n) throw runtime_error("truncated buffer");
    return out;
}
struct Form {
    vector<V> local=readList<V>();
    vector<array<U,2>> edges=readList<array<U,2>>();
};
int main(){
    auto fixed=readList<V>();auto faces=readList<T>();auto names=readList<U>();
    U objects=readList<U>()[0];vector<Form> forms(objects),bass(objects);
    auto matrix=readList<array<float,16>>();
    RTCDevice device=rtcNewDevice("threads=6");
    RTCScene scene=rtcNewScene(device);
    RTCGeometry g=rtcNewGeometry(device,RTC_GEOMETRY_TYPE_TRIANGLE);
    rtcSetSharedGeometryBuffer(g,RTC_BUFFER_TYPE_VERTEX,0,RTC_FORMAT_FLOAT3,fixed.data(),0,sizeof(V),fixed.size());
    rtcSetSharedGeometryBuffer(g,RTC_BUFFER_TYPE_INDEX,0,RTC_FORMAT_UINT3,faces.data(),0,sizeof(T),faces.size());
    rtcCommitGeometry(g); rtcAttachGeometry(scene,g); rtcReleaseGeometry(g);rtcCommitScene(scene);
    if(rtcGetDeviceError(device)!=RTC_ERROR_NONE)throw runtime_error("Cannot build Embree scene");
    map<tuple<int,int,int>,int> hits;
    vector<V> vertices;
    for(U j=0;j<matrix.size();j++){
        const auto& m=matrix[j];
        const auto& f=(j/objects%88<20?bass:forms)[j%objects];
        vertices.clear();
        for(auto p:f.local){
            vertices.push_back({
                m[0]*p.x+m[4]*p.y+m[8]*p.z+m[12],
                m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13],
                m[2]*p.x+m[6]*p.y+m[10]*p.z+m[14]});
        }
        for(auto [a,b]:f.edges) {
            V u=vertices[a],v=vertices[b];RTCRayHit ray{};
            ray.hit.geomID=RTC_INVALID_GEOMETRY_ID;
            ray.ray.org_x=u.x;ray.ray.org_y=u.y;ray.ray.org_z=u.z;
            ray.ray.dir_x=v.x-u.x;ray.ray.dir_y=v.y-u.y;ray.ray.dir_z=v.z-u.z;
            ray.ray.tnear=.00001f;ray.ray.tfar=.99999f;ray.ray.mask=~0u;
            rtcIntersect1(scene,&ray);
            if(ray.hit.geomID!=RTC_INVALID_GEOMETRY_ID)hits[{j/objects%88+21,j%objects,names[ray.hit.primID]}]++;
        }
    }
    for(auto [key,n]:hits){
        auto [midi,obj,name]=key;
        printf("%d %d %d %d\n",midi,obj,name,n);
    }
    rtcReleaseScene(scene);rtcReleaseDevice(device);
}
