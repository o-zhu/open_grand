// The short, broadband body response at the bridge. Pressure
// arrives over several milliseconds as flexural waves spread over the plate.
// One radiating field shared by the whole keyboard. Two complex poles with
// opposite residues make the displacement continuous at every new strike.
// State and coefficients are (Re L, Re R, Im L, Im R).
#define ARRIVALS (BOARDS+3+2*UPPER+72)
static struct {float c,s,r,treble;} rotation[ARRIVALS];
static struct {V free,front;} wavelet[ARRIVALS];
static V drive[88][ARRIVALS],flexural[88][ARRIVALS];
static int flexuralActive[88];
static int traveling,paths;
static float onsetDepth,scatterGain,fieldGain;
static inline void clearWaves(void){
    traveling=0;
    clear(wavelet,sizeof(wavelet));
}
EXPORT void responseMix(float spread,float early,float field){
    onsetDepth=spread;scatterGain=early;fieldGain=field;
}
EXPORT void platePath(int k,float hz,float loss,float rise){
    if(k<0||k>=ARRIVALS)return;
    double w=2*PI*dt*hz,r=exp(-loss*dt);
    rotation[k].c=r*cos(w);rotation[k].s=r*sin(w);rotation[k].r=exp(-rise*dt);
    rotation[k].treble=shoulder((hz-2320.f)/1140.f);
    if(k>=paths)paths=k+1;
}
EXPORT void excitation(int i,int k,float l,float r,float q,float p,float hard,float soft){
    if(i<0||i>=88||k<0||k>=ARRIVALS)return;
    V v={l,r,q,p};
    drive[i][k]=hard*v;
    flexural[i][k]=soft*v;
    if(soft>0)flexuralActive[i]=1;
}
static inline V rotateWave(V a,float c,float s){
    V b=__builtin_shufflevector(a,a,2,3,0,1);
    return a*c+b*(V){-s,-s,s,s};
}
static inline void launch(Note *a,int i){
    int high=a->colourSpeed>3.05f&&i>11&&i<76;
    if(!paths||(!high&&!flexuralActive[i]))return;
    float pressure=a->trim*.05f*pow(a->speed/3.65f,1.33)*(a->shifted?.78f:1.f);
    float gain=fieldGain*a->trim*.114f*pow(a->speed/4.42f,1.70)
        *shoulder((a->colourSpeed-3.05f)/1.72f)*(a->shifted?.78f:1.f);
    // At low speed the yielding felt spreads the load in time.
    // Short wavelengths are driven more weakly than the board as a whole.
    float soft=.918f*(1.f-shoulder((a->colourSpeed-1.46f)/3.78f));
    float previous=shoulder(traveling*dt*42.f);
    for(int k=0;k<paths;k++){
        float response=1.f-soft*rotation[k].treble;
        V v=response*(gain*drive[i][k]+pressure*flexural[i][k]);
        wavelet[k].free=wavelet[k].free*previous+v;
        wavelet[k].front=wavelet[k].front*previous+v;
    }
    traveling=(int)(.8f*sampleRate);
}
// Integrate four frames at once, retaining the original summation order.
static V pressureFrames[MAXN];
static inline int precomputeArrivals(int n){
    int count=traveling<n?traveling:n;
    int t=0;
    for(;t+3<count;t+=4){
        V x0={0},x1={0},x2={0},x3={0};
        for(int k=0;k<paths;k++){
            float c=rotation[k].c,s=rotation[k].s,r=rotation[k].r;
            V a=wavelet[k].free,b=wavelet[k].front;
            x0+=a-b;
            a=rotateWave(a,c,s);b=rotateWave(b,c,s)*r;
            x1+=a-b;
            a=rotateWave(a,c,s);b=rotateWave(b,c,s)*r;
            x2+=a-b;
            a=rotateWave(a,c,s);b=rotateWave(b,c,s)*r;
            x3+=a-b;
            wavelet[k].free=rotateWave(a,c,s);wavelet[k].front=rotateWave(b,c,s)*r;
        }
        pressureFrames[t]=x0;pressureFrames[t+1]=x1;
        pressureFrames[t+2]=x2;pressureFrames[t+3]=x3;
    }
    return t;
}
static inline void plateArrival(int t,int ready,float *l,float *r){
    if(!traveling)return;
    V x={0};
    if(t<ready)x=pressureFrames[t];
    else for(int k=0;k<paths;k++){
        float c=rotation[k].c,s=rotation[k].s;
        V a=wavelet[k].free,b=wavelet[k].front;
        x+=a-b;
        wavelet[k].free=rotateWave(a,c,s);
        wavelet[k].front=rotateWave(b,c,s)*rotation[k].r;
    }
    float g=caseLevel*shoulder(traveling*dt*42.f);
    *l+=x[0]*g;*r+=x[1]*g;
    traveling--;
}
