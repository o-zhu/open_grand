// Concert grand. SI internally except for felt compression (mm).
// Freestanding C, with the same DSP in the worklet, WAV renderer and fitting rig.
// A mode stores (omega * displacement, velocity). A positive, unforced step
// is a rotation and a contraction. All unison coupling acts on the common
// coordinate only. The lossless part never uses a near-DC two-pole recursion.
typedef float V __attribute__((vector_size(16)));
typedef unsigned int uint;
#define EXPORT __attribute__((visibility("default")))
extern double log(double),sin(double), cos(double), exp(double), pow(double,double);
#define PI 3.14159265358979323846
#define MAXP 112
#define LANES (MAXP/4)
#define MAXN 1024
#define STEP 16
#define BOARDS 176
#define UPPER 80
#define SYMPATHETIC 8
#define ECHOES 16
#define RING 16384
#define RAIL 8
#define RELEASE RAIL
#define CHECK (RAIL+2)
#define FRAME (CHECK+2)
static inline float low(float a,float b){return a<b?a:b;}
static inline float high(float a,float b){return a>b?a:b;}
static inline float absval(float a){return __builtin_fabsf(a);}
static inline float sum(V a){return (a[0]+a[2])+(a[1]+a[3]);}
static inline float saturate(float x){return low(1,high(0,x));}
// The listening path has a guard for unusually large chords or deliberate
// gain boosts. A linked gain preserves the instantaneous stereo direction.
// The offline writer retains floating-point headroom until it has both
// channels of the complete performance.
static int linearOutput;
EXPORT void unbounded(int enabled){linearOutput=enabled;}
static inline float linkedGain(float l,float r){
    float peak=high(absval(l),absval(r));
    if(!linearOutput&&peak>.90f){
        float x=(peak-.90f)/.085f;
        return (.90f+.085f*x/__builtin_sqrtf(1.f+x*x))/peak;
    }
    return 1.f;
}
typedef struct {V q,p;} Pair;
typedef struct {
    Pair state;
    Pair side;                  // horizontal branch, in quadrature
    V sideC,sideS,local;
    V c,s,subC,subS;            // one audio step, or one contact substep
    V midC,midS,invW,weight;    // observation at strike point
    V gain,drive;               // signed bridge force and point-force kick
} Mode;
typedef struct {
    Pair near,pressure;
    V poleC,poleS,feedC,feedS,aperture,coherentQ,coherentP;
    V shift,proj,bend,directQ,directP,lastProjection,midLoss;
    V axisQ,axisP,rimQ,rimP;
    Pair lateral,across;
    V sideQ,sideP,outerQ,outerP;
} Polar;
// Observation of the old motion during a repeated strike. These coordinates
// never enter the contact solve. Both old projections use the same free pole.
typedef struct {
    V c,s;
    Pair old,wire,front,second;
} Retake;
// Dispersive and prompt components in the observed field, independent
// of the forces on the strings. Each group follows four partials.
typedef struct {
    Pair fast,slow,front;
    // Radiation only. A delayed pressure path and a short, offset
    // resonance share the same incoming wave as the prompt field.
    Pair early,late,scatter;
    Pair plateMotion[2];
} PickupState;
typedef struct {
    PickupState state;
    struct {V c,s,amp,quad,side,across;} platePole[2];
    int hasPole;
    V radius,turnC,turnS,bandC,bandS,bandQ,bandP;
    V mix,weight,delayGain,split,offsetQ,offsetP;
    V first,window,source,level,accent;
    V rC,rS,dC,dS,residueQ,residueP;
    V sC,sS,sQ,sP;
} Pickup;
typedef struct {
    float c,s,gain,q,p;
} Axial;
typedef struct {
    Pair state,observed;
    V c,s,gain;
} Duplex;
typedef struct {
    Mode string[3][LANES];
    Pair shaft;
    V hc,hs,head,headX,axis,axisX;
    float lever[3],spacing,headInv,angleInv,travelAcross;
    Polar lateral[LANES];
    Pickup pickup[3];
    int pickups,dispersive,retained,wireGroups;
    Retake retake[LANES];
    float retakePressure;
    PickupState retakePath[3];
    V reaction[LANES],loss[LANES],color[LANES],touch[LANES],warm[LANES],crown[LANES],harmonic[LANES],gain[LANES];
    V forte[LANES],upperLoss[LANES];
    V firstGain[LANES],bodyGain[LANES],bodyExtra[LANES];
    float shading,bodyRate,settleRate,bodySpeed,bodyWidth;
    float settling,edge,broad,oldEdge,oldBroad;
    int hasUpperLoss;
    Axial axial[2];
    Duplex duplex[2];
    V patches[LANES],pads[2][LANES];
    float padNorm[2],padLoss,padGap,sideLoss,muteDose,workOnPads;
    int ends,flight;
    uint travel;
    float pulse[4096],impactGain,impactTrim,load,loadRate,rim,footprint;
    float boardGain,rustle;
    float rigidity,stretch,mixing,brightness,deflection,lastV,side;
    float longitudinal,dc,modalMass,lastX,shear;
    int axialModes,axialGroups;
    float softening,felt,energyRegister,sensitivity,outputGain,treble;
    int active,count,held,groups,sounding,ceiling,sub;
    int contact,age,last,impacts;
    // Repeated gravitational half-steps can fall below the precision
    // of a float during a fortissimo strike. Keep the rigid trajectory
    // in double precision, even though modal displacements use SIMD.
    double x,v;
    float colourSpeed;
    float speed,mass,exponent,stiff,viscosity;
    float recovery,relax,history[3];
    float intercept,tilt,bow,cubic,trim,curve[3][20];
    float level,peak,energy,initial,panL,panR;
    float force,threshold,mechanism,previous,dip,damp,tail,life,release;
    float gap[3],mobility,bed,bedV,click,contactNoise;
    float punchRate,punch,compression;
    float caughtSpeed,checkRate,checkInput,checkForce,checkImpulse;
    float catchBase,catchTilt,catchCurve,catchGain;
    int bottom,keyUp,shifted,firstWire,caught;
    int returnLeft;
    float returnKick,returnLoad;
} Note;
static Note note[88];
static float trace[1024][4],traceLean[1024][2];
// Only written in the isolated impact experiment. Forces are the
// quadrature averages over a sample. Energy is at the end of the step.
static float ledger[1024][7];
// Only the isolated inspector writes the displacements. Musical playback
// skips these stores and never reads back a recorded or simulated waveform.
static V shapes[1024][3][LANES];
static int inspecting,refinement;
static float midpoint;
static float left[MAXN],right[MAXN],bridge[MAXN];
// Separate regions of the bridge have distinct paths to the listeners.
static V locationWeight[88],sourceField[MAXN];
static float concentrated[MAXN];
static V work[MAXN][BOARDS/4],project[88][BOARDS/4];
// Complex pressure in the upper band. Coordinates [Re L, Im L,
// Re R, Im R] share a pole but have separate signed projections.
static V field[MAXN][UPPER],send[88][UPPER],airborne[UPPER];
static float upperC[UPPER];
static V upperS[UPPER];
static uint seed,silentFrames;
static float sampleRate,dt,sustain,room,actionGain,master,clockHz;
// Live monitor changes only. A static render takes the direct controls
// path. Each transition has one sample clock across all sounding keys.
static int fadeLength,fadeLeft;
static V fadeFrom,fadeTo,levels[MAXN];
static float escapeGap,coastDistance,checkDistance,voice;
EXPORT void voicing(float setting){voice=low(1.f,high(-1.f,setting));}
// With Lune, only the action reaches the mixer from this module. Keep
// the complete mechanical solve (including pressure-dependent mode
// retirement, sympathetic sends and exchanges) in both builds.
#ifdef MECHANISM_ONLY
enum { studyAudio=0 };
#else
enum { studyAudio=1 };
#endif
static float toneLevel,caseLevel,mechanismLevel,ringLevel,duplexLevel;
// Observation taps for the listening lab. No level changes the drivers
// of another layer. With a linear master the five layers add up.
EXPORT void layers(float tone,float body,float action,float harp,float ends){
    toneLevel=tone;caseLevel=body;mechanismLevel=action;ringLevel=harp;duplexLevel=ends;
}
static int sostenuto,soft,concert;
static float traditional,shortStop;
EXPORT void shiftStop(int alt){concert=!!alt;}
static uint captured[88];
typedef struct {V c,s,gainL,gainR,q,p;} Resonators;
static V phaseL[BOARDS/4],phaseR[BOARDS/4];
static Resonators board[BOARDS/4],harp[SYMPATHETIC*88/4];
// A second, unloaded plate is only observed when isolating the
// contribution of the raised strings in the listening laboratory.
static Pair unloaded[BOARDS/4];
static V bareC[BOARDS/4],bareS[BOARDS/4];
typedef struct {
    V drag;                // passive load when this damper is down
    V u;                   // signed, unit-length contact projection
    float *wire;           // energy coordinate q of a single partial
    Resonators *plate;     // one group of four plate eigenvectors
    float angle, sine, omc;
    float qL,qR,pL,pR;  // microphone projections of exchange increments
} Link;
static Link links[88*SYMPATHETIC];
static Link *connected[88*SYMPATHETIC];
static int connections;
static int exchangeStep,exchangePhase;
static float qJumpL,qJumpR,pJumpL,pJumpR;
static V openL[SYMPATHETIC*22],openR[SYMPATHETIC*22];
static V harpDrive[SYMPATHETIC*88/4],harpC[SYMPATHETIC*88/4],harpS[SYMPATHETIC*88/4];
static float history[ECHOES][RING],lp[ECHOES],early[2][RING];
#define IMAGES 40
typedef struct{int n;float a,b;} Ray;
static Ray rays[4][2][IMAGES];
static int rayCount[4][2];
static float source[4][RING],sky[2],gallery[2],venue,venueTarget,changing;
static int fieldStarted;
static float carryL[ECHOES],carryH[ECHOES];
static float diffusion[6][4096],light[2],roof[2];
static float roomBass[2],bassPole,airPole;
static int taps[6];
static const float scatter[6]={.00371,.00539,.01237,.01057,.01673,.01843};
// Global keybed, rim and rail modes. The signed drive depends on
// where a key or hammer delivers its impulse along the keyboard.
static Resonators bodyModes[FRAME];
// The key frame is farther from the listening pair than the crown.
// Keep this short acoustic path separate from the time of impact.
static float framePath[2][512];
static uint frameIndex,frameDelay;
static V bottomShape[88][RAIL],recoilShape[88][RAIL],checkShape[88][2];
static V bodyDrive[MAXN][FRAME],releaseShape[88][2],pedalKick[2];
static V liftShape[SYMPATHETIC*22];
static float tray,travelV,travelRate,travelPole,liftHeight[88],startHeight;
static float aperture[MAXN];
static int idx,delay[ECHOES],reflection[ECHOES];
static int returnLength;
static float returnPulse[512];
static float decay[ECHOES],dull,hiL,hiR;
// Geometrically staggered reflection times and scattering paths.
// The line lengths are bounded below RING even at 192 kHz.
static const float offsets[ECHOES]={
    .02137,.02471,.02813,.03029,.03253,.03587,.03959,.04231,
    .04667,.04979,.05361,.05837,.06349,.06811,.07493,.08081};
static const float earlyTime[ECHOES]={
    .0062,.0079,.0097,.0122,.0142,.0168,.0181,.0207,
    .0233,.0257,.0284,.0323,.0353,.0394,.0439,.0491};
static const float earlyGain[ECHOES]={
    .29,.31,-.246,.237,.215,-.21,.20,.187,
    .184,.16,.148,-.13,-.12,.111,.105,.098};
static const float diffSign[ECHOES]={
    1,-1,-1,1,-1,1,-1,1,1,1,1,-1,-1,1,-1,-1};
// Output polarities chosen by testing the reflection response
// around the scale and on a second logarithmic frequency grid.
static const float returnSign[ECHOES]={
    1,1,1,1,1,1,-1,-1,1,-1,-1,-1,-1,-1,1,-1};
static float air[ECHOES],lowSide,shelf,hf;
static inline void clear(void* v, uint bytes){
    volatile uint* a=(volatile uint*)v;
    for(uint i=0;i<bytes/4;i++)a[i]=0;
}
static inline float shoulder(float x){
    float u=saturate(x);
    return u*u*(3.f-2.f*u);
}
#include "attack.h"
static inline float noise(){
    seed^=seed<<13;seed^=seed>>17;seed^=seed<<5;
    return (int)seed*4.656612873e-10f;
}
// Concert hall. Each input radiates into two different measured paths.
// First arrival stays on the instrument's clock. See NOTICE.txt for
// the Detmold sources, stereo decoding and adaptation.
#include "ir.h"
#define SECTIONS 7
// The playable piano uses a separate simulated room. Only the isolated
// mechanical listening study needs its historical microphone comparison.
#ifndef MECHANISM_ONLY
static const union {
    unsigned char bytes[36000*4*4];
    float taps[36000*4];
} responses={.bytes={
#embed "concert.f32"
}};
#endif
typedef struct { V b0,b1,b2,a1,a2; } Section;
static Section shape[SECTIONS],pattern[2];
static float seat,seatTarget,seatSide,seatGain;
static struct { V filtered[SECTIONS][2];float low; } audience;
static void seatInit(int rate){
    seat=seatTarget=0;seatSide=1;seatGain=1;
    for(int j=0;j<SECTIONS;j++)shape[j]=(Section){.b0={1,1,0,0}};
    pattern[0]=pattern[1]=(Section){.b0={1,1,0,0}};
#ifndef MECHANISM_ONLY
    irInit(responses.taps,36000,rate);
#endif
}
EXPORT void position(float width,float sensitivity){
    seatSide=width;seatGain=sensitivity;
}
EXPORT void offAxis(int i,float hz,float q,float mid,float side){
    if(i<0||i>=SECTIONS+2)return;
    Section *filter=i<SECTIONS?&shape[i]:&pattern[i-SECTIONS];
    double w=2*PI*hz*dt,k=sin(w)/(2*q),b=-2*cos(w);
    for(int j=0;j<2;j++){
        double amp=j?side:mid;
        double a=1/(1+k/amp);
        filter->b0[j]=(1+k*amp)*a;filter->b1[j]=b*a;
        filter->b2[j]=(1-k*amp)*a;filter->a1[j]=b*a;
        filter->a2[j]=(1-k/amp)*a;
    }
}
// A soft knee on the physical impact speed separates felt excitation
// from acoustic pressure at forte. One measured gain curve per key,
// indexed by the player's incoming speed. No output envelope follower.
#define TOUCH_POINTS 56
static int touchPoints;
static float touchSpeed[TOUCH_POINTS],touchDb[88][TOUCH_POINTS],speedSpan[88];
static float colourMix,offsetMix,lossMix;
// Smooth measure of recent hammer work. It can colour a new excitation,
// never change a held key, open a damper or generate new pressure. Two
// time constants keep coincident hammers independent of key order.
static float workFast,workSlow,workFastStep,workSlowStep,workAmount,workRecent;
EXPORT void activity(float amount,float attack,float release){
    workAmount=amount;
    workFastStep=exp(-dt/attack);
    workSlowStep=exp(-dt/release);
}
EXPORT void contourMix(float colour,float offset,float loss){
    colourMix=colour;offsetMix=offset;lossMix=loss;
}
EXPORT void hammerRange(int i,float span){
    if(i>=0&&i<88)speedSpan[i]=span;
}
EXPORT void pressurePoint(int i,int k,float speed,float db){
    if(i<0||i>=88||k<0||k>=TOUCH_POINTS)return;
    touchSpeed[k]=speed;
    touchDb[i][k]=db;
    if(k>=touchPoints)touchPoints=k+1;
}
static inline float touchGain(int i,float command){
    int k=1;
    while(k+1<touchPoints&&touchSpeed[k]<command)k++;
    float u=saturate((command-touchSpeed[k-1])/(touchSpeed[k]-touchSpeed[k-1]));
    return exp(.11512925465f*((1-u)*touchDb[i][k-1]+u*touchDb[i][k]));
}

// Two short scattered paths from the highly directional attack.
// Delays and gains are estimates for the near pair. Keep these returns
// outside the measured impulse and keep their history across seat changes.
static float bloomWeight,crestStrength,driftWeight,scatterWidth,scatterTone;
EXPORT void colourRise(float strength,float rise,float spread,float width,float amount){
    bloomWeight=strength;crestStrength=rise;driftWeight=spread;
    scatterWidth=width;scatterTone=amount;
}
static float focused[MAXN],spatial[MAXN],blendNear,amountNear,focusPole,trimPole,widthPole,trimColor,boostColor;
EXPORT void perspective(float a,float b,float f,float c,float g,float w){
    blendNear=a;amountNear=b;
    focusPole=1-exp(-2*PI*f*dt);
    trimPole=1-exp(-2*PI*102*dt);
    trimColor=c;boostColor=g;
    widthPole=w;
}
static float edgeDrive[MAXN],edgeSide[MAXN],edgePole,scatterPhase;
static int edgeDelay[6];
static struct {float buf[5][4096],lo[3],phase,body,side,high;V pole[2][2];} edge;

static inline float edgeHigh(int i,float x){
    float y=(1.f-.5f*edgePole)*(x-edge.lo[i]);
    edge.lo[i]+=edgePole*(x-edge.lo[i]);
    return y;
}
static inline float edgeScatter(int j,float x,float k){
    float *p=edge.buf[j-1];
    float y=p[(idx-edgeDelay[j])&4095]-k*x;
    p[idx&4095]=x+k*y;
    return y;
}
static inline void scatterAttack(int t,float *mid,float *side){
    V x={edgeDrive[t],edgeSide[t],0,0},before=x;
    for(int j=0;j<2;j++){
        Section f=pattern[j];V *z=edge.pole[j];
        V y=f.b0*x+z[0];
        z[0]=f.b1*x-f.a1*y+z[1];z[1]=f.b2*x-f.a2*y;
        x=y;
    }
    *mid+=scatterTone*(x[0]-before[0]);
    *side+=scatterWidth*(x[1]-before[1]);
    float *p=edge.buf[4];
    p[idx&4095]=edgeHigh(1,edgeHigh(0,edgeDrive[t]));
    float a=p[(idx-edgeDelay[0])&4095],b=p[(idx-edgeDelay[5])&4095];
    a=edgeScatter(2,edgeScatter(1,a,-.65f),.68f);
    b=edgeScatter(4,edgeScatter(3,b,.61f),-.58f);
    *mid+=0.431335f*(a+b);
    // An all-pass offsets the differential arrival without changing its gain.
    float spread=scatterPhase*(a-b)+edge.phase;
    edge.phase=scatterPhase*spread-(a-b);
    *side+=0.791960f*spread+0.430f*edgeHigh(2,edgeSide[t]);
}
static inline void seating(int t,float *l,float *r,float a,float b){
    if(seat!=seatTarget){
        seat+=changing*(seatTarget-seat);
        if(absval(seat-seatTarget)<.0001f)seat=seatTarget;
    }
    // Apply the aperture before the room, not to the reflections arriving
    // from independent directions. Keep the impulse history up to date in
    // every setting so that a live switch cannot replay an earlier chord.
    float mid=.5f*(a+b),side=.5f*(a-b);
    audience.low+=shelf*(side-audience.low);
    side-=.713f*audience.low;
    float wL,wR;
    edge.body+=focusPole*(focused[t]-edge.body);
    edge.side+=focusPole*(spatial[t]-edge.side);
    edge.high+=trimPole*(edge.body-edge.high);
    float farther=mid-blendNear*edge.body;
    float angle=side-amountNear*edge.side;
    irStep(farther+angle,farther-angle,&wL,&wR);
    mid+=boostColor*edge.body-trimColor*edge.high;
    side-=widthPole*edge.side;
    scatterAttack(t,&mid,&side);
    V x={mid,side*seatSide,0,0};
    for(int j=0;j<SECTIONS;j++){
        Section f=shape[j];V *z=audience.filtered[j];
        V y=f.b0*x+z[0];
        z[0]=f.b1*x-f.a1*y+z[1];z[1]=f.b2*x-f.a2*y;
        x=y;
    }
    if(seat==0.f||room==0.f)return;
    // Scale the received field separately from the direct pair. At zero
    // reflections both the room and the off-axis colour disappear.
    float u=low(1.f,room/.38f),amount=u*u*(3.f-2.f*u);
    float send=seatGain*(room/.38f)*(1+.82f*.38f)/(1+.82f*room);
    float near=seatGain*(1-.19f*high(0.f,room-.38f));
    float first=a-.713f*audience.low,second=b+.713f*audience.low;
    float left=first+amount*(near*(x[0]+x[1])-first)+send*wL;
    float right=second+amount*(near*(x[0]-x[1])-second)+send*wR;
    *l+=seat*(left-*l);*r+=seat*(right-*r);
}

EXPORT void init(int rate){
    sampleRate=rate;dt=1.f/rate;
    linearOutput=0;
    seatInit(rate);
    touchPoints=0;clear(speedSpan,sizeof(speedSpan));contourMix(0,1,1);
    workFast=workSlow=workRecent=workAmount=workFastStep=workSlowStep=0;
    perspective(0,0,0,0,0,0);colourRise(0,0,0,0,0);paths=0;responseMix(0,0,0);
    clear(flexuralActive,sizeof(flexuralActive));
    const float path[6]={0.0046222f,0.0058927f,0.0136972f,0.0081917f,0.0123299f,0.0063404f};
    for(int j=0;j<6;j++)edgeDelay[j]=(int)low(4095.f,high(1.f,rate*path[j]+.5f));
    edgePole=1-exp(-2*PI*1890.0/rate);
    scatterPhase=exp(-2*PI*3550.0/rate);
    layers(1,1,1,1,1);voice=0;
#ifndef MECHANISM_ONLY
    clear(airborne,sizeof(airborne));clear(field,sizeof(field));
#endif
    clear(openL,sizeof(openL));clear(openR,sizeof(openR));clear(liftShape,sizeof(liftShape));
    clear(harpC,sizeof(harpC));clear(harpS,sizeof(harpS));clear(harpDrive,sizeof(harpDrive));
    exchangeStep=high(1,__builtin_floorf(rate/10000.f));exchangePhase=0;
    qJumpL=qJumpR=pJumpL=pJumpR=0;
    clear(links,sizeof(links));clear(unloaded,sizeof(unloaded));
    clear(note,sizeof(note));clear(board,sizeof(board));clear(harp,sizeof(harp));
#ifndef MECHANISM_ONLY
    clear(history,sizeof(history));clear(early,sizeof(early));clear(lp,sizeof(lp));
    clear(diffusion,sizeof(diffusion));clear(light,sizeof(light));clear(roof,sizeof(roof));
    clear(&edge,sizeof(edge));clearWaves();
    clear(roomBass,sizeof(roomBass));clear(&audience,sizeof(audience));
#endif
    clear(captured,sizeof(captured));clear(bodyModes,sizeof(bodyModes));
    clear(bodyDrive,sizeof(bodyDrive));tray=travelV=0;
    // A unit-area raised cosine spreads the return impulse over
    // an estimated 2 ms of felt compression at the rest cushion.
    returnLength=(int)low(512,high(2,.002f*rate+.5f));
    for(int i=0;i<returnLength;i++)
        returnPulse[i]=(1-cos(2*PI*(i+.5)/returnLength))/returnLength;
    frameIndex=0;frameDelay=(uint)low(510,.00225f*rate+.5f);
    clear(framePath,sizeof(framePath));
#ifndef MECHANISM_ONLY
    clear(rayCount,sizeof(rayCount));clear(source,sizeof(source));
    clear(sky,sizeof(sky));clear(gallery,sizeof(gallery));
#endif
    changing=1-exp(-1/(.040*rate));venue=venueTarget=0;fieldStarted=0;
    seed=59601;silentFrames=0;
    for(int i=0;i<6;i++)taps[i]=(int)(rate*scatter[i])|1;
    refinement=1;
    sustain=0;concert=soft=sostenuto=idx=0;room=.28f;actionGain=.5f;master=1.f;
    fadeLeft=0;fadeLength=(int)(rate*.018f+.5f);
    hiL=hiR=lowSide=0;
    dull=1-exp(-2*PI*4500/rate);
    airPole=1-exp(-2*PI*7200/rate);
    bassPole=1-exp(-2*PI*850/rate);
    hf=1-exp(-2*PI*2360/rate);
    for(int i=0;i<ECHOES;i++){
        delay[i]=(int)(rate*offsets[i])|1;
        reflection[i]=(int)(rate*earlyTime[i]);
        decay[i]=exp(-6.90776*offsets[i]/2.31);
        carryL[i]=exp(-6.90776*offsets[i]/2.59)-decay[i];
        carryH[i]=exp(-6.90776*offsets[i]*(1/1.14-1/2.59))
                 -exp(-6.90776*offsets[i]*(1/.78-1/2.31));
        air[i]=exp(-6.90776*offsets[i]*(1/.78-1/2.31));
    }
    clockHz=1-exp(-2*PI*23/rate);
    shelf=1-exp(-2*PI*582/rate);
}
// Used by the offline convergence study before registering any modes.
EXPORT void refinementFactor(int factor){refinement=factor>=1&&factor<=8?factor:1;}
EXPORT void regulation(float coast,float gap,float check){coastDistance=coast;escapeGap=gap;checkDistance=check;}
EXPORT void location(int i,float a,float b,float c,float d){
    locationWeight[i]=(V){a,b,c,d};
}
EXPORT void arrival(int i,int ear,float seconds,float gain){
    int j=rayCount[i][ear];
    if(j>=IMAGES||seconds<dt||seconds*sampleRate>=RING-1)return;
    float delay=seconds*sampleRate;
    Ray* e=&rays[i][ear][j];
    e->n=(int)delay;
    e->b=(delay-e->n)*gain;
    e->a=gain-e->b;
    rayCount[i][ear]++;
}
EXPORT void spaceType(float hall){
    venueTarget=saturate(hall);seatTarget=saturate(hall-1.f);
    if(!fieldStarted){venue=venueTarget;seat=seatTarget;}
}
EXPORT void config(int i,int n,float mass,float exponent,float stiff,float viscosity,float level,float pan,float hertz,float lifetime,float gap,float sensitivity){
    Note *a=&note[i];
    a->hasUpperLoss=0;
    a->count=n;a->mass=mass;a->exponent=exponent;a->stiff=stiff;a->viscosity=viscosity;
    a->level=level;a->panL=__builtin_sqrtf(1-pan);a->panR=__builtin_sqrtf(1+pan);
    a->life=lifetime;
    a->treble=saturate((hertz-1080)/1260);
    // The shortest strings launch the narrowest packets. Project
    // these through the same finite bridge footprint as the low plate.
    float u=saturate((hertz-2700.f)/1500.f);
    a->footprint=u*u*(3-2*u);
    a->softening=1-.71f*saturate((hertz-269)/590.f);
    a->sensitivity=sensitivity;
    a->gap[0]=0;a->gap[1]=gap;a->gap[2]=.48f*gap;
    // Resolve brief secondary contacts as the strings overtake the
    // rebounding hammer. The faster treble clock includes wire modes
    // well above the playback band in the contact compliance.
    a->sub=refinement*high(1,__builtin_ceilf((hertz>900?368000.f:184000.f)*dt));
}
// Three vertical beam modes and one torsional mode. Mass-normalized
// vectors are evaluated at the tip. The near-zero pinned rotation
// already has its own coordinate and effective mass in the action.
EXPORT void flex(int i,int k,float hz,float shape,float pitch){
    Note *a=&note[i];
    float w=2*PI*hz,t=.5f*w*dt/a->sub;
    a->hc[k]=cos(t);a->hs[k]=sin(t);
    if(k==3){
        a->axis[k]=shape;a->axisX[k]=shape/w;
    }else{
        a->head[k]=shape;a->headX[k]=shape/w;
    }
    a->spacing=pitch;
    a->headInv=1.f/a->mass+sum(a->head*a->head);
    a->angleInv=sum(a->axis*a->axis);
}
EXPORT void stops(float factory,float alternate){traditional=factory;shortStop=alternate;}
EXPORT void response(int i,float a,float b,float c,float d){
    note[i].intercept=a;note[i].tilt=b;note[i].bow=c;note[i].cubic=d;
}
// Radiation only. An independent calibration of the shifted action
// accounts for the very different transfer of a two-wire strike.
// Basis is C2 in log speed, with constant extrapolation at the ends.
EXPORT void powerCurve(int i,int stop,int j,float coefficient){
    note[i].curve[stop][j]=coefficient;
}
static inline float projection(Note *a,int stop,float command){
    float t=high(0,low(16.999f,5.45f*log(command/.35f)));
    int k=(int)t;
    float u=t-k,v=1-u;
    const float *row=&a->curve[stop][k];
    float y=row[0]*v*v*v+row[1]*(4-6*u*u+3*u*u*u)
           +row[2]*(4-6*v*v+3*v*v*v)+row[3]*u*u*u;
    return exp(.0191882091083f*y); // ln(10) / (20 * 6)
}
EXPORT void hysteresis(int i,float fraction,float seconds,float power,float stiffness,float rate){
    Note *a=&note[i];
    a->relax=1-exp(-dt/(a->sub*seconds));
    a->recovery=fraction;a->exponent=power;a->stiff=stiffness;a->viscosity=rate;
}
EXPORT void sympathetic(int i,int mode,float hertz){
    Note *a=&note[i];
    int j=mode*22+i/4,k=i%4;
    Resonators* h=&harp[j];
    double w=2*PI*hertz*dt;
    double r=exp(-(.94+.00122*hertz+.5*mode)*dt);
    harpC[j][k]=r*cos(w);harpS[j][k]=r*sin(w);
    h->gainL[k]=a->panL;h->gainR[k]=a->panR;
}
EXPORT void ringGain(int i,int mode,float q,float p){
    int j=mode*22+i/4,k=i%4;
    openL[j][k]=harp[j].gainL[k]*q;openR[j][k]=harp[j].gainR[k]*q;
    harp[j].gainL[k]*=p;
    harp[j].gainR[k]*=p;
}
EXPORT void link(int i,int mode,int group,float k0,float k1,float k2,float k3){
    Link* e=&links[mode+SYMPATHETIC*i];
    V k={k0,k1,k2,k3};
    float len=__builtin_sqrtf(sum(k*k));
    if(len<1e-6f)return;
    e->angle=dt*len*exchangeStep;
    e->u=k/len;
    e->wire=(float*)&harp[mode*22+i/4].q+i%4;
    e->plate=&board[group];
}
EXPORT void feltLoad(int i,int mode,float a,float b,float c,float d){
    links[mode+SYMPATHETIC*i].drag=(V){a,b,c,d};
}
// EA is the axial rigidity of the core wire, not of its copper jacket.
// The first two axial modes are driven by pairs of transverse modes.
EXPORT void wire(int i,float EA,float tension,float length,float mass,float speed,float exchange){
    Note *a=&note[i];
    a->rigidity=EA;a->modalMass=mass;
    a->stretch=EA/(4*tension*tension*length*a->count);
    a->mixing=exchange;
    for(int j=0;j<2;j++){
        double f=speed/(2*length)*(j+1);
        if(f>8000)break;
        Axial *x=&a->axial[j];
        double w=2*PI*f*dt,loss=exp(-(9+.003*f)*dt);
        x->c=cos(w)*loss;x->s=sin(w)*loss;
        x->gain=(j?-.5f:.5f)/(1+.00015f*f);
        a->axialModes=j+1;
    }
}
// One transverse fundamental for each of three non-speaking segments
// and a second partial on the centre wire. Modes at Nyquist are omitted.
EXPORT void duplex(int i,int end,int j,float freq,float loss,float gain){
    Note *a=&note[i];
    if(freq>=sampleRate*.435f)return;
    Duplex *h=a->duplex+end;
    double angle=2*PI*freq*dt,r=exp(-loss*dt);
    h->c[j]=r*cos(angle);h->s[j]=r*sin(angle);
    h->gain[j]=gain;
    if(a->ends<=end)a->ends=end+1;
}
EXPORT void travel(int i,float seconds,float gain,float rate,float trim){
    note[i].impactGain=gain;
    note[i].impactTrim=trim;
    note[i].loadRate=1-exp(-2*PI*rate*dt);
    note[i].flight=(int)low(4095.f,seconds*sampleRate+.5f);
}
EXPORT void soundPath(int i,float boardGain,float rustle){
    note[i].boardGain=boardGain;
    note[i].rustle=rustle;
}
EXPORT void colour(int i,int k,float slope,float contour,float crown,float forte,float accent,float loss){
    note[i].touch[k/4][k%4]=slope;
    note[i].warm[k/4][k%4]=contour;
    note[i].crown[k/4][k%4]=crown;
    note[i].forte[k/4][k%4]=forte;
    if(k<12)note[i].pickup[k/4].accent[k%4]=accent;
    // Loss is in inverse seconds. The first three partials retain
    // the existing long decay and the natural beat of the unison.
    float rate=k<3?0.f:low(48.f,high(0.f,loss));
    note[i].upperLoss[k/4][k%4]=rate;
    if(rate>0.f)note[i].hasUpperLoss=1;
}
// The same string drives the prompt, developing and sustained field.
// Coefficients below are linear pressure ratios minus one.
EXPORT void sounding(int i,int k,float first,float body,float late,float attack,float decay,float base,float width){
    if(i<0||i>=88||k<0||k>=MAXP||attack<=0||decay<=attack||width<=0)return;
    Note *a=&note[i];
    a->firstGain[k/4][k%4]=first;
    a->bodyGain[k/4][k%4]=body-first;
    a->bodyExtra[k/4][k%4]=late-body;
    a->bodyRate=1.f/attack;a->settleRate=1.f/decay;
    a->bodySpeed=base;a->bodyWidth=1.f/width;
}
EXPORT void padShape(int i,int k,float back,float front){
    Note *a=&note[i];
    a->pads[0][k/4][k%4]=back;
    a->pads[1][k/4][k%4]=front;
    a->padNorm[0]+=back*back;
    a->padNorm[1]+=front*front;
}
// Signed complex pickup of the lateral and differential motion.
// No coupling or change to either polarization's free response.
EXPORT void wirePressure(int i,int k,float transverse,float phase,float twist,float tilt,float sideQ,float sideP,float outerQ,float outerP){
    if(i<0||i>=88||k<0||k>=8||note[i].count!=3)return;
    Note *a=&note[i];
    if(a->wireGroups<=k/4)a->wireGroups=k/4+1;
    Polar *h=&a->lateral[k/4];
    int l=k%4;
    h->axisQ[l]=transverse;
    h->axisP[l]=phase;
    h->rimQ[l]=twist;
    h->rimP[l]=tilt;
    h->sideQ[l]=sideQ;
    h->sideP[l]=sideP;
    h->outerQ[l]=outerQ;
    h->outerP[l]=outerP;
}
// The two outer gains have opposite increments, leaving an
// in-phase vertical unison unchanged. Use this same projection when
// capturing an already sounding note for the next hammer strike.
static inline Pair pressureMode(Note *a,int k,Pair z,Pair v){
    if(k>=a->wireGroups)return z;
    Polar *h=&a->lateral[k];
    Pair first=a->string[0][k].state,last=a->string[2][k].state;
    V x=last.q-first.q,y=last.p-first.p;
    return (Pair){z.q+h->axisQ*v.q-h->axisP*v.p+h->rimQ*x-h->rimP*y,
                  z.p+h->axisQ*v.p+h->axisP*v.q+h->rimQ*y+h->rimP*x};
}
// The differential pressure picks up part of the common field.
EXPORT void apertureLoss(int i,int k,float level){
    if(i<0||i>=88||k<0||k>=MAXP)return;
    note[i].lateral[k/4].midLoss[k%4]=1.f-level;
}
EXPORT void mode(int i,int j,int k,float freq,float shape,float mass,float out,float intrinsic,float common,float slope,float tint,float phase,float directQ,float directP,float angle,float rise,float patch,float reactive){
    Note *a=&note[i];
    int g=k/4,l=k%4;
    Mode *b=&a->string[j][g];
    double w=2*PI*freq,step=w*dt,sub=step/a->sub;
    double radius=exp(-intrinsic*dt);
    b->weight[l]=shape;b->drive[l]=shape*(dt/a->sub)/mass;
    if(j==0){
        a->mobility+=shape*shape/mass;
        a->harmonic[g][l]=step;
        a->color[g][l]=tint;a->patches[g][l]=patch;
        a->reaction[g][l]=reactive;
        Polar *h=&a->lateral[g];
        h->bend[l]=slope;
        h->directQ[l]=directQ;h->directP[l]=directP;
        // Stable complex pole at the partial, damped by a finite radiation
        // bandwidth. Driven by the signed bridge reaction. The response
        // to a second strike begins in the previous field, without a gate.
        double rho=exp(-dt/rise);
        h->aperture[l]=1-rho;
        h->poleC[l]=rho*cos(step);h->poleS[l]=rho*sin(step);
        h->feedC[l]=(1-rho)*cos(angle);h->feedS[l]=(1-rho)*sin(angle);
        h->coherentQ[l]=cos(angle);h->coherentP[l]=sin(angle);
        // A fraction of the common motion is exchanged with the more
        // weakly radiating horizontal polarization. Both use the same
        // mass scale. The rate grows with the bridge conductance.
        h->shift[l]=.62f*a->mixing/(1+.00041f*freq)+.16f*common;
        h->proj[l]=.138f;
        if(freq<8200 && a->axialModes)a->axialGroups=g+1;
    }
    b->invW[l]=1/w;b->gain[l]=out;
    // A separate second polarization for each wire. Small variations
    // in restraint at the pins change the transverse splitting. The
    // per-wire term and the common bridge term have different paths.
    double sideAngle=step+phase*(1+.26*cos(5.61*i+2.12*j+.52*k))*dt;
    double sideRad=exp(-(.73*intrinsic+.091)*dt);
    b->sideC[l]=sideRad*cos(sideAngle);b->sideS[l]=sideRad*sin(sideAngle);
    b->local[l]=(.17*a->mixing/(1+.00041*freq)+.03*common)*(1+.54*sin(2.31*j+3.16*i+.46*k));
    b->c[l]=radius*cos(step);b->s[l]=radius*sin(step);
    // The mean rotation of a unison is still a contraction.
    a->retake[g].c[l]+=b->c[l]/a->count;
    a->retake[g].s[l]+=b->s[l]/a->count;
    b->subC[l]=cos(sub);b->subS[l]=sin(sub);
    b->midC[l]=cos(.5*sub);b->midS[l]=sin(.5*sub);
    a->loss[g][l]=common/a->count*dt;
    if(out!=0)a->ceiling=g+1;
    a->groups=g+1;
}
// The two paths resolve a little of the pressure around a wire
// frequency instead of putting the entire first arrival on the carrier.
// Vary phase and bandwidth smoothly by course and partial. These are
// voicing choices. Prepare once, outside the running signal path.
static void pathColour(Pickup *r,int i,int k,int j,float step){
    float c=sin(.979*i+3.218*k+.517*k*k+4.54);
    float e=sin(2.133*i+.711*k+1.763*k*k+4.54*2.43);
    float q=sin(4.745*i-1.946*k+.46*k*k+4.54*.89);
    float upper=shoulder(.48f*k),roll=1.f-.69f*shoulder((k-6.f)*.20f);
    float area=(.74f+.26f*shoulder((i-49.f)*.2f))*(.7f+.36f*shoulder((k-2.5f)*.34f));
    float tau=.036f*(1.08f+.12f*c+.095f*e-.27f*shoulder((k-4.f)*.32f));
    if(k==0&&bloomWeight!=0)tau=.044f*(1.f+.14f*c+.084f*e);
    double detuneRate=k==0&&bloomWeight!=0?driftWeight:7.21;
    double radius=exp(-dt/tau),w=step+2*PI*dt*detuneRate*q;
    r->radius[j]=radius;
    r->turnC[j]=radius*cos(w);r->turnS[j]=radius*sin(w);
    r->mix[j]=shoulder(k*.64f)*roll;
    r->weight[j]=4.9f*(.96f+.19f*e)*area*(1.f-radius);
    float detune=(c>=0?34.f:-34.f)*(.84f+.30f*e+.27f*c*c)*(.65f+.35f*upper);
    float phase=(q>=0?1.f:-1.f)*(1.69f+.37f*e);
    float strength=.66f*(.62f+.38f*shoulder(.65f*k))*roll;
    radius=exp(-dt/.043);w=step+2*PI*dt*detune;
    r->bandC[j]=radius*cos(w);r->bandS[j]=radius*sin(w);
    r->bandQ[j]=strength*cos(phase);r->bandP[j]=strength*sin(phase);
}
// Two nearby soundboard resonances projected into the stereo pair.
EXPORT void platePole(int i,int k,int j,float hz,float loss,float q,float p,float side,float across){
    if(i<0||i>=88||k<0||k>=4||j<0||j>=2)return;
    Pickup *h=note[i].pickup;
    double r=exp(-dt*loss),step=dt*2*PI*hz;
    h->platePole[j].c[k]=r*cos(step);
    h->platePole[j].s[k]=r*sin(step);
    h->platePole[j].amp[k]=q;
    h->platePole[j].quad[k]=p;
    h->platePole[j].side[k]=side;
    h->platePole[j].across[k]=across;
    h->hasPole=1;
}
EXPORT void pickup(int i,int k,float fastQ,float fastP,float offset,float loss,
                   float slowQ,float slowP,float split,float decay){
    if(k<0||k>=12)return;
    Note *a=&note[i];
    int g=k/4,l=k%4;
    Pickup *h=a->pickup+g;
    double step=a->harmonic[g][l],rad=exp(-loss*dt),w=step+2*PI*offset*dt;
    pathColour(h,i,k,l,step);
    h->rC[l]=cos(step);h->rS[l]=sin(step);
    h->dC[l]=rad*cos(w);h->dS[l]=rad*sin(w);
    h->residueQ[l]=fastQ;h->residueP[l]=fastP;
    rad=exp(-decay*dt);w=step+2*PI*split*dt;
    h->sC[l]=rad*cos(w);h->sS[l]=rad*sin(w);
    h->sQ[l]=slowQ;h->sP[l]=slowP;
    a->pickups=g+1;
}
// A faster first arrival on the bridge follows changes in the complex
// envelope. Its contribution falls away as the wire reaches steady motion.
// Different strike weights change only the incoming wave on a re-strike.
EXPORT void front(int i,int k,float amount,float edge,float seconds){
    if(k<0||k>=12)return;
    Pickup *h=note[i].pickup+k/4;
    h->first[k%4]=amount;h->level[k%4]=edge;
    h->window[k%4]=exp(-dt/seconds);
}
EXPORT void resonance(int i,float freq,float loss,float ql,float qr,float gl,float gr){
    Resonators *h=&board[i/4];int k=i%4;
    double w=2*PI*freq*dt,r=exp(-loss*dt);
    h->c[k]=r*cos(w);h->s[k]=r*sin(w);
    h->gainL[k]=gl;h->gainR[k]=gr;
    bareC[i/4][k]=h->c[k];bareS[i/4][k]=h->s[k];
    phaseL[i/4][k]=ql;phaseR[i/4][k]=qr;
}
EXPORT void coupling(int i,int j,float weight){
    project[i][j/4][j%4]=weight;
}
EXPORT void airbornePole(int k,float hz,float loss){
    double w=2*PI*hz*dt;
    double r=exp(-loss*dt);
    upperC[k]=r*cos(w);
    float s=r*sin(w);
    upperS[k]=(V){-s,s,-s,s};
}
EXPORT void pressureTap(int i,int k,float a,float b,float c,float d){
    send[i][k]=(V){a,b,c,d};
}
EXPORT void structuralMode(int k,float hz,float rate,float left,float right){
    Resonators *h=&bodyModes[k/4];int j=k%4;
    double w=2*PI*hz*dt,r=exp(-rate*dt);
    h->c[j]=r*cos(w);h->s[j]=r*sin(w);
    h->gainL[j]=left;h->gainR[j]=right;
}
EXPORT void structuralLoad(int i,int k,float bottom,float recoil){
    bottomShape[i][k/4][k%4]=bottom;
    recoilShape[i][k/4][k%4]=recoil;
}
EXPORT void releaseMode(int k,float pedalGain){
    pedalKick[k/4][k%4]=pedalGain;
}
EXPORT void releaseLoad(int i,int k,float gain){
    releaseShape[i][k/4][k%4]=gain;
}
EXPORT void checkLoad(int i,int k,float gain){
    checkShape[i][k/4][k%4]=gain;
}
EXPORT void checkRadiation(int i,float base,float tilt,float curve){
    note[i].catchBase=base;note[i].catchTilt=tilt;note[i].catchCurve=curve;
}
EXPORT void lift(int i,int mode,float height,float impulse){
    liftHeight[i]=height;
    liftShape[mode*22+i/4][i%4]=impulse;
}
EXPORT void traySpring(float w){
    travelRate=w;travelPole=exp(-w*dt);
}
EXPORT void settleTray(){
    // Random-access reconstruction does not play a footstep at the seek.
    tray=sustain;travelV=0;
}
EXPORT void controls(float mix,float mechanical,float volume){
    fadeLeft=0;
    room=saturate(mix);actionGain=saturate(mechanical);master=volume;
}
EXPORT void liveControls(float mix,float mechanical,float volume){
    if(!fieldStarted||silentFrames>5*sampleRate){
        controls(mix,mechanical,volume);
        return;
    }
    V to={saturate(mix),saturate(mechanical),volume,0};
    V now={room,actionGain,master,0};
    V diff=to-(fadeLeft?fadeTo:now);
    if(diff[0]==0.f&&diff[1]==0.f&&diff[2]==0.f)return;
    // A fast drag starts again from the last audible sample.
    fadeFrom=now;fadeTo=to;fadeLeft=fadeLength;
}
static inline void interpolateLevels(int n){
    // Hold the exact target at and beyond the end of the fade.
    for(int t=0;t<n;t++){
        float u=(float)(fadeLength-fadeLeft+t)/fadeLength;
        float s=u*u*(3.f-2.f*u);
        levels[t]=t>=fadeLeft?fadeTo:fadeFrom+(fadeTo-fadeFrom)*s;
    }
}
EXPORT void pedal(int code,float down){
    if(code==64&&sustain!=saturate(down)){
        sustain=saturate(down);silentFrames=0;
    }
    if(code==66){
        if(!sostenuto&&down>.5f)for(int i=0;i<71;i++)captured[i]=note[i].held;
        sostenuto=down>.5f;
    }
    if(code==67)soft=down>.5f;
}
EXPORT void down(int i){
    if(i<0||i>=88)return;
    note[i].held=1;note[i].release=0;note[i].keyUp=0;
}
// Hold the previous observation for the first 12 ms, then hand the whole
// unison back to the new projection over 78 ms. Fresh keys skip this path.
static inline float retakeWeight(float t){
    return shoulder((.090f-t)*(1.f/.078f));
}
static inline void scalePickup(PickupState *r,float scale){
    r->fast.q*=scale;r->fast.p*=scale;
    r->slow.q*=scale;r->slow.p*=scale;
    r->front.q*=scale;r->front.p*=scale;
    r->early.q*=scale;r->early.p*=scale;
    r->late.q*=scale;r->late.p*=scale;
    r->scatter.q*=scale;r->scatter.p*=scale;
    for(int j=0;j<2;j++){r->plateMotion[j].q*=scale;r->plateMotion[j].p*=scale;}
}
static inline void strikeNote(int i,float speed,float command,float makeup){
    if(i<0||i>=88||!(speed>0))return;
    Note* a=&note[i];
    if(!a->active)for(int j=0;j<a->count;j++)for(int k=0;k<a->groups;k++)a->string[j][k].state=(Pair){0};
    else for(int j=0;j<a->count;j++)for(int k=a->sounding;k<a->groups;k++)a->string[j][k].state=(Pair){0};
    if(!a->active){
        a->dc=a->longitudinal=a->load=a->rim=0;a->travel=0;a->returnLeft=0;
        for(int k=0;k<a->ends;k++)a->duplex[k].state=a->duplex[k].observed=(Pair){0};
        for(int j=0;j<2;j++)a->axial[j].p=a->axial[j].q=0;
    }
    for(int k=a->active?a->sounding:0;k<a->groups;k++){
        if(k<a->pickups)a->pickup[k].state=(PickupState){0};
        a->lateral[k].near=a->lateral[k].pressure=(Pair){0};
        a->lateral[k].lateral=a->lateral[k].across=(Pair){0};
        for(int j=0;j<a->count;j++)a->string[j][k].side=(Pair){0};
    }
    const int ringing=a->active?a->sounding:0;
    const float oldTrim=a->trim,oldGain=a->outputGain*oldTrim;
    const float since=a->age*dt;
    a->sounding=a->ceiling;a->held=a->active=a->contact=1;
    a->age=a->last=a->impacts=0;
    for(int j=0;j<a->count;j++)a->history[j]=0;
    a->x=a->damp=a->release=a->energy=a->peak=0;
    a->padLoss=a->padGap=a->sideLoss=a->muteDose=a->workOnPads=0;
    // The shift selects a different strip of felt without changing
    // free flight. Freeze that geometry until the hammer rebounds.
    a->shifted=soft;
    a->firstWire=soft&&!concert&&a->count==3;
    a->shaft=(Pair){0};
    a->travelAcross=soft?(concert?shortStop:traditional):0;
    for(int j=0;j<a->count;j++)a->lever[j]=(j-.5f*(a->count-1))*a->spacing-a->travelAcross;
    // Read the input gesture before the hammer speed limit. The
    // constrained force and string energy do not depend on the pickup.
    float solo=shoulder((command-a->bodySpeed)*a->bodyWidth);
    float response=workAmount*workRecent/(workRecent+.125f);
    a->shading=solo+(1.f-solo)*shoulder((command-1.27f)/2.52f)*response;
    a->colourSpeed=speed+colourMix*(command-speed);
    a->v=a->speed=low(7.f,speed);
    // A grazing, near-ballistic strike may never reach the normal
    // 0.5 mN reporting floor. Only scale the contact detector here,
    // leaving the force law and the free-flight timing untouched.
    float weak=saturate(a->speed/.06f);
    a->threshold=.0005f*weak*weak*weak*weak;
    a->lastV=-a->speed;a->lastX=0;
    a->trim=projection(a,soft?(concert?2:1):0,command)*makeup;
    // Effective contact stiffness varies with penetration rate. The first
    // compliant layers of the felt dominate very quiet strikes.
    // The adjustable voicing is read only at impact. The shortest
    // hammers use a smaller stiffness change to preserve their contact.
    float setting=voice<0?voice*a->softening:voice;
    a->felt=a->stiff*exp(.81f*setting*(1-.74f*a->treble))*pow((a->speed+.27f)/2.4f,.33f*(1-.94f*a->treble));
    // A small gain slope models the remaining dynamic variation of
    // effective radiation. The unmodified force still drives the strings.
    a->outputGain=a->level*pow((a->speed+.33f)/2.75f,.141f*a->sensitivity);
    // Smooth velocity-dependent projection of the solved motion.
    // It has no effect on the impact forces or energy exchange.
    float x=high(-1.f,low(1.f,(__builtin_sqrtf(a->speed)-1.5f)/.95f));
    a->outputGain*=exp(a->intercept+x*(a->tilt+x*(a->bow+x*a->cubic)));
    if(a->shifted){
        // Fresh felt and the different force projection of the unison.
        // Keep the thin, highly compressed treble skin near its stiffness.
        a->felt*=.72f+.265f*a->treble;
        a->outputGain*=a->firstWire?.83f:.79f;
        setting-=.51f;
    }
    a->brightness=(a->speed-2.13f)/(1.2f+a->speed)+.47f*setting;
    // A broad correction for the speed dependence of tone colour.
    // Preserve its sign across the full range of hammer speeds.
    float u=high(-1.1f,low(1.1f,x-.15f+.23f*setting));
    float crown=exp(-2.80f*(x-.05f)*(x-.05f));
    // A quick pressure component grows smoothly with hammer speed.
    float frontWeight=saturate(1.18f*x+.35f+.17f*setting);
    frontWeight*=frontWeight*(3-2*frontWeight);
    // Hard strokes can produce a short bright onset without the same
    // colour persisting in the ringing string. Both terms vanish at
    // lighter touches. They depend on hammer speed at the strings.
    float forte=shoulder((a->colourSpeed-3.015f)/2.03f);
    float join=shoulder(800.f*since);
    a->oldEdge=ringing?(1-join)*a->oldEdge+join*a->edge*shoulder((.2f-since)*8.f):0.f;
    a->oldBroad=ringing?(1-join)*a->oldBroad+join*a->broad*shoulder((.83f-since)*1.72f):0.f;
    a->edge=scatterGain*shoulder((a->colourSpeed-3.17f)/1.84f);
    a->broad=shoulder((a->colourSpeed-2.88f)/2.01f)*shoulder((46.f-i)/10.f);
    float depth=onsetDepth*shoulder((a->colourSpeed-3.08f)/1.65f)*shoulder((i-40.f)/8.f)*shoulder((65.f-i)/5.f);
    a->dispersive=depth>0.f||(ringing&&a->dispersive);
    a->settling=a->hasUpperLoss?lossMix*shoulder((a->colourSpeed-3.19f)/1.33f):0.f;
    for(int k=0;k<a->pickups;k++){
        Pickup *r=a->pickup+k;
        r->source=r->first+frontWeight*r->level+forte*r->accent;
        V share=depth*r->mix,amount=offsetMix*depth*(1.f+.53f*r->source);
        r->delayGain=share*(.54f+.61f*r->source)*r->weight;
        r->split=.88f*share*r->source;
        r->offsetQ=r->bandQ*amount;r->offsetP=r->bandP*amount;
    }
    if(a->pickups&&bloomWeight!=0){
        Pickup *first=a->pickup;
        float intensity=shoulder((a->colourSpeed-3.06f)/1.48f);
        float focus=shoulder((i-28.f)/16.f)*shoulder((68.f-i)/5.f);
        float strength=bloomWeight*focus*intensity;
        float z=first->source[0];
        first->split[0]=strength*(.376f+.31f*z);
        first->delayGain[0]=(1.f-first->radius[0])*strength*crestStrength*(1.17f+.64f*z);
        first->offsetQ[0]*=1.f-.63f*strength;first->offsetP[0]*=1.f-.63f*strength;
        if(strength>0.f)a->dispersive=1;
    }
    // Lower frame resonances of the returning hammer.
    a->catchGain=exp(a->catchBase+x*a->catchTilt+crown*a->catchCurve);
    for(int k=0;k<a->groups;k++){
        // Positive velocity colour, with a [2/2] Pade approximation
        // to the exponential. A linear tilt can reverse the upper
        // partials near the threshold of a very quiet note.
        V t=a->color[k]*a->brightness+u*a->touch[k]+high(-voice,0)*a->warm[k]+crown*a->crown[k];
        V u=1+t*t*(1.f/12.f);
        a->gain[k]=a->string[0][k].gain*((u+.5f*t)/(u-.5f*t))*(1.f+forte*a->forte[k]);
    }
    if(ringing){
        // A returning wire can be below its rest position. Start the
        // incoming hammer at the first surface it would meet, never
        // inside the unison with elastic energy already in the felt.
        for(int j=a->firstWire;j<a->count;j++){
            V displacement={0};
            for(int k=0;k<ringing;k++){
                Mode *b=&a->string[j][k];
                displacement+=b->state.q*b->invW*b->weight;
            }
            a->x=low(a->x,sum(displacement)+a->gap[j]);
        }
        if(a->x<0)a->v=__builtin_sqrtf(a->speed*a->speed-2.f*9.80665f*a->x);
        // On a rapid re-strike, a moving unison can put a hard edge on
        // partials well above the fundamental. Voicing choice: temper
        // the pickup in proportion to the motion left in the wires.
        // No change to the hammer, unison beats or lowest partial.
        float motion=__builtin_sqrtf(high(0.f,a->energyRegister));
        float stroke=__builtin_sqrtf(.5f*a->mass)*a->speed;
        float edge=.52f*motion/((motion+.21f*stroke+1.e-12f)*(1.f+4.2f*since));
        float base=a->harmonic[0][0];
        float knee=high(1700.f*dt*2.f*PI,3.7f*base);
        for(int k=0;k<a->sounding;k++){
            V w=a->harmonic[k];
            V ratio=(w*w-base*base)/(w*w+knee*knee);
            a->gain[k]*=1.f-edge*ratio;
        }
        // New touch and shift settings change the units of the pressure
        // coordinates. Preserve both poles of the previous acoustic
        // field in output units through the change of basis.
        // The short segments already ringing belong to the previous
        // observation. Their next excitation uses the new trim.
        float carry=a->retained?retakeWeight(since):0.f;
        float ends=oldTrim/a->trim;
        for(int k=0;k<a->ends;k++){
            Pair old=a->duplex[k].observed,z=a->duplex[k].state;
            a->duplex[k].observed=(Pair){ends*(z.q+carry*(old.q-z.q)),
                                         ends*(z.p+carry*(old.p-z.p))};
        }
        float scale=oldGain/(a->outputGain*a->trim);
        // Very short, overlapping gestures have not established a stable
        // old carrier. Retain the audible poles and taper only the new drive.
        float established=shoulder((since-.018f)*20.f);
        for(int k=0;k<ringing;k++){
            Polar *h=&a->lateral[k];
            h->near.q*=scale;h->near.p*=scale;
            h->lateral.q*=scale;h->lateral.p*=scale;
            h->across.q*=scale;h->across.p*=scale;
            // Capture the old projected pressure and its underlying motion.
            // Even if the key repeats inside the fade, carry just its current
            // value. Scale the prior correction into the new pressure units.
            Retake *r=&a->retake[k];
            V q={0},p={0},acrossQ={0},acrossP={0};
            for(int j=0;j<a->count;j++){
                Mode *b=&a->string[j][k];
                q+=b->state.q+h->proj*b->side.p;
                p+=b->state.p-h->proj*b->side.q;
                acrossQ+=b->side.q;acrossP+=b->side.p;
            }
            Pair projected=pressureMode(a,k,(Pair){q,p},(Pair){acrossQ,acrossP});
            q=projected.q;p=projected.p;
            V x=h->coherentQ*q+h->coherentP*p;
            V y=h->coherentQ*p-h->coherentP*q;
            V g=h->lastProjection;
            float prior=k<a->retained?carry*scale:0.f;
            r->old.q=established*(scale*g*x+prior*(r->old.q-g*r->wire.q));
            r->old.p=established*(scale*g*y+prior*(r->old.p-g*r->wire.p));
            r->wire=(Pair){established*x,established*y};
            r->front.q*=prior;r->front.p*=prior;
            r->second.q*=prior;r->second.p*=prior;
            h->lastProjection=a->gain[k];
            if(k<a->pickups){
                scalePickup(&a->pickup[k].state,scale);
                scalePickup(&a->retakePath[k],prior);
            }
            h->pressure.q*=scale;h->pressure.p*=scale;
        }
    }
    // The retake correction changes only the observed microphone signal.
    a->retained=studyAudio?ringing:0;
    a->energyRegister=0;
    a->initial=.5f*a->mass*a->speed*a->speed;
    a->mechanism=a->previous=a->force=0;
    // The bed impact follows the same coast and flight as the 3D key.
    // Soft-pedal voicing has no effect on this timing.
    float launch=__builtin_sqrtf(command*command+2*9.80665f*escapeGap);
    float toBottom=coastDistance/launch-2*escapeGap/(launch+command);
    a->bottom=(int)(high(0,toBottom)*sampleRate+.5f);
    a->keyUp=0;
    a->bed=a->bedV=a->click=a->contactNoise=0;
    // A compliant front-rail punching spreads the key's impulse over
    // a short interval. Two real poles give a unit-area force pulse.
    // Contact stiffens with speed. Times are voicing estimates.
    a->punchRate=1-exp(-dt/(.00014f+.00107f/(1+speed*speed)));
    a->punch=a->compression=0;
    a->caught=-2;
    a->checkRate=a->checkImpulse=a->checkInput=a->checkForce=a->caughtSpeed=0;
}
EXPORT void keybed(int i,float seconds){
    if(i>=0&&i<88)note[i].bottom=seconds<0?-1:(int)(low(.25f,seconds)*sampleRate+.5f);
}
EXPORT void hit(int i,float command){
    if(i<0||i>=88||!(command>0))return;
    float speed=command,gain=1.f;
    if(touchPoints>=2&&speedSpan[i]>0.f&&command>touchSpeed[0]){
        // Unit slope at the knee. Approach the limit asymptotically.
        float excess=command-touchSpeed[0],x=excess/speedSpan[i];
        speed=touchSpeed[0]+excess/__builtin_sqrtf(1.f+x*x);
        gain=touchGain(i,command);
    }
    strikeNote(i,speed,command,gain);
    float energy=.5f*note[i].mass*low(command*command,49.f);
    workFast+=energy;workSlow+=energy;
}
// Force mode integrates angular flight with axle friction. Its measured
// arrival overrides the ballistic score path, including an unseated check.
EXPORT void backcheck(int i,float seconds,float speed){
    Note *a=&note[i];
    a->caught=seconds<0?-1:(int)(low(.25f,seconds)*sampleRate+.5f);
    a->caughtSpeed=high(0,speed);
}
EXPORT void up(int i){
    if(i>=0&&i<88)note[i].held=0;
}
// Midpoint kick. Every string sees its own displacement/velocity and gap.
// The same nonnegative force slows the hammer and accelerates the string.
static inline float collision(Note* a){
    float d=dt/a->sub,total=0,individual[3]={0};
    a->deflection=0;
    for(int t=0;t<a->sub;t++){
        float force=0,feed=0,slope[3],free[3],rates[3];
        // Exact gravity half-step on both sides of an impulsive exchange.
        a->x+=(a->v-2.4516625f*d)*(.5f*d);a->v-=4.903325f*d;
        Pair sh=a->shaft;
        sh=(Pair){a->hc*sh.q+a->hs*sh.p,a->hc*sh.p-a->hs*sh.q};
        float x=a->x+sum(a->headX*sh.q),v=a->v+sum(a->head*sh.p);
        float roll=sum(a->axisX*sh.q),spin=sum(a->axis*sh.p);
        if(inspecting){
            midpoint=x;a->deflection=0;
            if(a->age<1024){
                traceLean[a->age][0]=roll;
                traceLean[a->age][1]=x-a->x;
            }
        }
        float moment=0,cross=0,inertia=0;
        for(int j=0;j<a->count;j++){
            Mode* s=a->string[j];
            V disp={0},speed={0};
            for(int k=0;k<a->groups;k++){
                Mode *b=s+k;
                Pair z=b->state;
                V local=(b->midC*z.q+b->midS*z.p)*b->invW;
                disp+=local*b->weight;
                if(inspecting&&t+1==a->sub&&a->age<1024)shapes[a->age][j][k]=local;
                speed+=(b->midC*z.p-b->midS*z.q)*b->weight;
            }
            float arm=a->lever[j];
            float h=(x+arm*roll-sum(disp)-a->gap[j])*1000.f;
            float rate=v+arm*spin-sum(speed);
            rates[j]=rate;
            float elastic=0;
            if(h>0&&j>=a->firstWire){
                a->deflection=high(a->deflection,h);
                elastic=a->felt*pow(h,a->exponent);
            }
            // Relaxation of compacted felt. One causal state per struck wire,
            // with no tension when decompression breaks the contact.
            float change=a->relax*(elastic-a->history[j]);
            elastic=high(0,elastic-a->recovery*(a->history[j]+.5f*change));
            a->history[j]+=change;
            // Diagonal string mobility, shared transverse acceleration
            // and a torque on the shank from each off-axis wire.
            float e=elastic/(1+.5f*d*a->mobility*a->viscosity*elastic);
            free[j]=e*high(0.f,1.f+a->viscosity*rate);
            slope[j]=free[j]>0?e*a->viscosity*.5f*d:0;
            force+=free[j];feed+=slope[j];
            moment+=arm*free[j];cross+=arm*slope[j];inertia+=arm*arm*slope[j];
        }
        float sumFree=force,torque=moment;
        float reaction=0,twist=0;
        for(int pass=0;pass<a->count;pass++){
            // Solve the 2 x 2 Schur complement of the midpoint velocities.
            float A=1+feed*a->headInv,B=cross*a->angleInv;
            float C=cross*a->headInv,D=1+inertia*a->angleInv;
            float det=A*D-B*C;
            reaction=a->headInv*(D*sumFree-B*torque)/det;
            twist=a->angleInv*(A*torque-C*sumFree)/det;
            int changed=0;
            for(int j=0;j<a->count;j++){
                float arm=a->lever[j];
                if(free[j]<slope[j]*(reaction+arm*twist)){
                    sumFree-=free[j];feed-=slope[j];
                    torque-=arm*free[j];cross-=arm*slope[j];inertia-=arm*arm*slope[j];
                    free[j]=slope[j]=0;changed=1;
                }
            }
            if(!changed)break;
        }
        float realized=0;
        moment=0;
        for(int j=0;j<a->count;j++){
            Mode *s=a->string[j];
            float body=reaction+a->lever[j]*twist;
            float f=high(0.f,free[j]-slope[j]*body);
            realized+=f;moment+=a->lever[j]*f;
            if(inspecting)individual[j]+=f;
            a->energy+=f*(rates[j]-.5f*d*(a->mobility*f+body))*d;
            for(int k=0;k<a->groups;k++){
                Mode *b=s+k;
                Pair z=b->state;V kick=b->drive*f;
                b->state=(Pair){b->subC*z.q+b->subS*z.p+b->midS*kick,
                                b->subC*z.p-b->subS*z.q+b->midC*kick};
            }
        }
        force=realized;
        sh.p-=d*(force*a->head+moment*a->axis);
        a->shaft=(Pair){a->hc*sh.q+a->hs*sh.p,a->hc*sh.p-a->hs*sh.q};
        a->v-=d*force/a->mass;
        a->x+=(a->v-2.4516625f*d)*(.5f*d);a->v-=4.903325f*d;
        total+=force;
    }
    total/=a->sub;
    if(inspecting&&a->age<1024){
        float* row=ledger[a->age];
        for(int j=0;j<3;j++)row[j]=individual[j]/a->sub;
        V wires={0};
        for(int j=0;j<a->count;j++)for(int k=0;k<a->groups;k++){
            Pair z=a->string[j][k].state;
            wires+=z.q*z.q+z.p*z.p;
        }
        row[3]=.5f*a->modalMass*sum(wires);
        row[4]=.5f*a->mass*a->v*a->v+9.80665f*a->mass*a->x;
        row[5]=.5f*sum(a->shaft.q*a->shaft.q+a->shaft.p*a->shaft.p);
        // Includes reversible elastic storage during contact.
        row[6]=a->energy;
    }
    if(total>a->threshold){if(a->force<=a->threshold)a->impacts++;a->last=a->age+1;a->lastV=a->v;a->lastX=a->x;}
    a->peak=high(a->peak,total);a->force=total;
    if((a->v<0&&a->x<-.0003f&&total==0&&a->age-a->last>sampleRate*.0004f)||a->age>=sampleRate*.019f){
        a->contact=0;
        if(a->caught==-2){
            // As in action.mjs, free descent begins at the last resolved
            // contact. A new strike can intercept this descent.
            float v=high(0,-a->lastV);
            float u=__builtin_sqrtf(v*v+2*9.80665f*checkDistance);
            int end=a->last+(int)(sampleRate*(2*checkDistance/(v+u))+.5f);
            a->caughtSpeed=u;
            a->caught=(a->last&&a->bottom>=0&&a->bottom<=end)?end:-1;
        }
    }
    return total;
}
// A symmetric unison component drives the bridge. Its exchange with
// lateral motion is a Givens rotation in mass-scaled coordinates. With
// the losses zero the transform is orthogonal to integration accuracy.
static inline Pair rotate(Pair z,V rad){
    V half=.5f*rad;
    V s=rad/(1+half*half),c=1-half*s;
    return (Pair){z.q*c+z.p*s,z.p*c-z.q*s};
}
static inline void couple(Note* a,int n){
    float step=dt*n;

    // Mean rise in tension from extension. First-order perturbation about
    // the current scale. Saturate outside the small-strain regime.
    float stretch=low(.0009f,a->stretch*a->energyRegister);
    V energy={0};
    for(int k=0;k<a->sounding;k++){
        Pair mean={0},across={0};
        for(int j=0;j<a->count;j++){
            Pair p=a->string[j][k].state;mean.q+=p.q;mean.p+=p.p;
            Pair u=a->string[j][k].side;across.q+=u.q;across.p+=u.p;
            energy+=p.q*p.q+p.p*p.p+u.q*u.q+u.p*u.p;
        }
        mean.q/=(float)a->count;mean.p/=(float)a->count;
        across.q/=(float)a->count;across.p/=(float)a->count;
        Polar *h=&a->lateral[k];
        // Modal mean square under both contact pads. The term is
        // diagonal here. The unresolved compliance fills in nodal nulls.
        V ratio=1-a->patches[k]*(a->damp*step);
        V loss=a->loss[k]*(float)(n*a->count);
        V l=1-loss,sideGain=1-.061f*loss;
        V t=.5f*h->shift*step;
        V v=(2*t)/(1+t*t),cs=1-t*v;
        // Only motion shared by the unison drives the support. A
        // reactive load rotates this component independently of the
        // differential coordinates. Its real part dissipates energy.
        Pair support=rotate(mean,a->reaction[k]*step);
        Pair z=rotate(across,a->reaction[k]*(.061f*step));
        V sideRatio=1-a->patches[k]*(a->sideLoss*step);
        V x=cs*sideGain*z.q-across.q-v*l*support.q;
        V y=cs*sideGain*z.p-across.p-v*l*support.p;
        V q=(l*cs)*support.q-mean.q+v*sideGain*z.q;
        V p=(l*cs)*support.p-mean.p+v*sideGain*z.p;
        V rad=a->harmonic[k]*low(.075f,n*stretch);
        if(k<a->retained){
            // The old contribution follows the same returning dampers, loss
            // and mean reactive phase. It cannot sustain a released key.
            Retake *r=&a->retake[k];
            V g=l*ratio,turn=rad+a->reaction[k]*step;
            Pair u=rotate(r->old,turn),v=rotate(r->wire,turn);
            r->old=(Pair){g*u.q,g*u.p};
            r->wire=(Pair){g*v.q,g*v.p};
        }
        for(int j=0;j<a->count;j++){
            Mode *b=&a->string[j][k];
            Pair u={b->state.q+q,b->state.p+p};
            Pair w={b->side.q+x,b->side.p+y};
            V r=b->local*(step*.5f);
            V s=(2*r)/(1+r*r),c=1-r*s;
            Pair main={ratio*(c*u.q+s*w.q),ratio*(c*u.p+s*w.p)};
            Pair side={sideRatio*(c*w.q-s*u.q),sideRatio*(c*w.p-s*u.p)};
            b->state=rotate(main,rad);
            b->side=rotate(side,rad);
        }
    }
    a->energyRegister=.5f*a->modalMass*sum(energy);
}
// Sum and difference products of transverse slopes. Excitation is the
// mean across a unison, reduced to the first two axial modes and the
// uniform quadratic term. See Bank & Sujbert (2005). No feedback from
// fast longitudinal waves other than the mean tension correction above.
static inline float axial(Note *a){
    int count=a->axialGroups<a->sounding?a->axialGroups:a->sounding;
    if(!count)return 0;
    V prev={0},u={0},v={0},squared={0};
    float first=0;
    for(int k=0;k<count;k++){
        V m=a->string[0][k].state.q;
        for(int j=1;j<a->count;j++)m+=a->string[j][k].state.q;
        m*=a->lateral[k].bend;
        if(!k)first=m[0];
        squared+=m*m;
        u+=m*__builtin_shufflevector(prev,m,3,4,5,6);
        v+=m*__builtin_shufflevector(prev,m,2,3,4,5);
        prev=m;
    }
    float target[2]={sum(u),sum(v)+.5f*first*first};
    float tension=.25f*sum(squared);
    for(int k=0;k<a->axialModes;k++){
        Axial *x=&a->axial[k];
        float q=x->q-target[k];
        x->q=target[k]+x->c*q+x->s*x->p;
        x->p=x->c*x->p-x->s*q;
        tension+=x->q*x->gain;
    }
    // Radiating projection of the changing axial force at the bridge.
    tension*=a->rigidity*a->count;
    a->dc+=low(1,420*dt)*(tension-a->dc);
    a->longitudinal+=low(1,24000*dt)*(tension-a->dc-a->longitudinal);
    return a->longitudinal;
}
// Intermittent part-pedal contact. Project each wire onto the two
// finite felt patches. A rising crest that reaches a pad loses normal
// momentum. Project the impulse back with the very same signed shape.
// Unlike the distributed static loss this also redistributes energy
// between modes. With v = b'p and j = u*v/(1+u*b'b), the change in
// kinetic energy is M*(.5*j*j*b'b-j*v) <= 0 for any nonnegative u.
static inline void catchString(Note *a){
    for(int j=0;j<a->count;j++){
        Mode *s=a->string[j];
        for(int m=0;m<2;m++){
            V h={0},v={0};
            for(int k=0;k<a->sounding;k++){
                V b=a->pads[m][k];
                h+=b*s[k].state.q*s[k].invW;
                v+=b*s[k].state.p;
            }
            float depth=sum(h)-a->padGap,velocity=sum(v);
            if(depth<=0||velocity<=0)continue;
            // Bounded compliance over the first 25 micrometres.
            float u=a->padLoss*dt*depth/(depth+.000025f);
            float kick=u*velocity/(1+u*a->padNorm[m]);
            for(int k=0;k<a->sounding;k++)s[k].state.p-=kick*a->pads[m][k];
            a->workOnPads+=a->modalMass*kick*(velocity-.5f*kick*a->padNorm[m]);
        }
    }
}
// The instrument omits the microphone-only correction on a repeat. This
// lets the compiler inline the pickup into frame(). Preserve the original
// rounding of its force on the sympathetic strings after inlining.
#ifdef MECHANISM_ONLY
#define PRESERVE_PRESSURE_ORDER _Pragma("clang fp reassociate(off)")
#else
#define PRESERVE_PRESSURE_ORDER
#endif
// Apply the same linear pickup to the wire and the temporary change
// of projection, with independent state. Only the wire drives the harp.
static inline Pair pickupPath(Note *a,int k,PickupState *state,Pair y,
                              V real,V imag,float drive,float shape,V *force,V *direct){
    // The rotating difference has a zero at the nominal
    // partial. A constant-amplitude carrier cannot keep
    // exciting either pole. Both follow the pad on release.
    Pickup *r=&a->pickup[k];
    V u=real-(r->rC*y.q+r->rS*y.p);
    V v=imag-(r->rC*y.p-r->rS*y.q);
    float keep=1-a->damp*dt;
    if(r->hasPole){
        for(int j=0;j<2;j++){
            Pair z=state->plateMotion[j];
            V dq=u+keep*(r->platePole[j].c*z.q+r->platePole[j].s*z.p);
            V dp=v+keep*(r->platePole[j].c*z.p-r->platePole[j].s*z.q);
            state->plateMotion[j]=(Pair){dq,dp};
            {
                PRESERVE_PRESSURE_ORDER
                *force+=r->platePole[j].amp*dq+r->platePole[j].quad*dp;
            }
            *direct+=r->platePole[j].side*dq+r->platePole[j].across*dp;
        }
    }
    Pair a0=state->front;
    V loss=keep*r->window;
    V prompt=r->source-drive*r->split;
    V start=prompt*u+loss*(r->rC*a0.q+r->rS*a0.p);
    V rise=prompt*v+loss*(r->rC*a0.p-r->rS*a0.q);
    real+=start;imag+=rise;
    state->front=(Pair){start,rise};
    if(a->dispersive){
        // A cascade of damped rotating poles spreads the
        // leading wave over the first few tens of milliseconds.
        // The separate detuned path is in near quadrature.
        V g=shape*u,f=shape*v;
        Pair p=state->early;
        V a0=r->delayGain*g+keep*r->radius*(r->rC*p.q+r->rS*p.p);
        V b0=r->delayGain*f+keep*r->radius*(r->rC*p.p-r->rS*p.q);
        state->early=(Pair){a0,b0};
        p=state->late;
        V x=a0+keep*(r->turnC*p.q+r->turnS*p.p);
        V y=b0+keep*(r->turnC*p.p-r->turnS*p.q);
        state->late=(Pair){x,y};
        p=state->scatter;
        V j=r->offsetQ*g+r->offsetP*f+keep*(r->bandC*p.q+r->bandS*p.p);
        V l=r->offsetQ*f-r->offsetP*g+keep*(r->bandC*p.p-r->bandS*p.q);
        state->scatter=(Pair){j,l};
        real+=x+j;imag+=y+l;
    }
    Pair b=state->fast;
    V dq=u+keep*(r->dC*b.q+r->dS*b.p);
    V dp=v+keep*(r->dC*b.p-r->dS*b.q);
    state->fast=(Pair){dq,dp};
    {
        PRESERVE_PRESSURE_ORDER
        *force+=r->residueQ*dq+r->residueP*dp;
    }
    *direct+=1.34f*(r->residueP*dq-r->residueQ*dp);
    if(k<2){
        b=state->slow;
        dq=u+keep*(r->sC*b.q+r->sS*b.p);
        dp=v+keep*(r->sC*b.p-r->sS*b.q);
        state->slow=(Pair){dq,dp};
        real+=r->sQ*dq+r->sP*dp;
        imag+=r->sQ*dp-r->sP*dq;
    }
    return (Pair){real,imag};
}
static inline float frame(Note *a){
    V force={0},direct={0},shear={0},wave={0},retake={0};
    int contact=a->contact;
    float t=a->age*dt;
    // Smooth overlapping rises with no hard switch to the singing tone.
    float body=0,carry=0;
    if(a->shading>0.f){
        float x=t*a->bodyRate,y=t*a->settleRate;
        body=x*x/(1.f+x*x);
        carry=body*y*y/(1.f+y*y);
    }
    float drive=a->dispersive?shoulder((.147f-t)*16.f):0.f;
    float shape=drive*(1.f-.49f*shoulder((t-.008f)*64.f));
    float retained=a->retained?retakeWeight(t):0.f;
    if(retained<=0.f)a->retained=0;
    if(contact)collision(a);
    for(int k=0;k<a->sounding;k++){
        Polar *h=&a->lateral[k];
        // The horizontal force reaches the listener through a
        // different bridge transfer. A quadrature projection prevents
        // spurious destructive interference at the polarization beat.
        V q={0},p={0},acrossQ={0},acrossP={0};
        for(int j=0;j<a->count;j++){
            Mode *b=&a->string[j][k];Pair u=b->state;
            Pair z=b->side;
            b->side=(Pair){b->sideC*z.q+b->sideS*z.p,b->sideC*z.p-b->sideS*z.q};
            acrossQ+=b->side.q;acrossP+=b->side.p;
            if(!contact){
                u=(Pair){b->c*u.q+b->s*u.p,b->c*u.p-b->s*u.q};
                b->state=u;
            }
            q+=u.q;p+=u.p;
        }
        q+=acrossP*h->proj;p-=acrossQ*h->proj;
        V out=a->gain[k];
        shear+=q*out;
        Pair projected=pressureMode(a,k,(Pair){q,p},(Pair){acrossQ,acrossP});
        q=projected.q;p=projected.p;
        // Keep shear and its plate excitation unchanged. A repeated
        // strike starts in the previous pressure field through h->near.
        if(a->shading>0.f)
            out*=1.f+a->shading*(a->firstGain[k]+body*a->bodyGain[k]+carry*a->bodyExtra[k]);
        h->lastProjection=out;
        if(k<a->wireGroups){
            Pair first=a->string[0][k].state,last=a->string[2][k].state;
            V x=last.q-first.q,y=last.p-first.p;
            V v=acrossQ*h->sideQ-acrossP*h->sideP+x*h->outerQ-y*h->outerP;
            V w=acrossP*h->sideQ+acrossQ*h->sideP+y*h->outerQ+x*h->outerP;
            Pair z=h->lateral;
            V u=h->poleC*z.q+h->poleS*z.p+out*(h->feedC*v+h->feedS*w);
            V p=h->poleC*z.p-h->poleS*z.q+out*(h->feedC*w-h->feedS*v);
            h->lateral=(Pair){u,p};
            z=h->across;
            h->across=(Pair){h->poleC*z.q+h->poleS*z.p+u*h->aperture,
                             h->poleC*z.p-h->poleS*z.q+p*h->aperture};
            direct+=h->across.q;
        }
        // Cascaded passive poles broaden the pressure wave in time.
        // Both rotate with the partial so the filtering is applied to
        // its envelope. Start a repeat in the residual acoustic field.
        Pair u=h->near;
        V x=h->poleC*u.q+h->poleS*u.p+out*(h->feedC*q+h->feedS*p);
        V w=h->poleC*u.p-h->poleS*u.q+out*(h->feedC*p-h->feedS*q);
        h->near=(Pair){x,w};
        // Undo the directional microphone rotation to observe the
        // coherent bridge component of each travelling wave.
        wave+=x*h->coherentQ+w*h->coherentP;
        if(studyAudio&&k<a->retained){
            // Replace only the old wire's new projection. Keep the fresh
            // impulse, coherent shear and first acoustic pole unchanged.
            Retake *r=&a->retake[k];
            Pair u=r->old,v=r->wire,z=r->front;
            r->old=(Pair){r->c*u.q+r->s*u.p,r->c*u.p-r->s*u.q};
            r->wire=(Pair){r->c*v.q+r->s*v.p,r->c*v.p-r->s*v.q};
            V dq=r->old.q-out*r->wire.q,dp=r->old.p-out*r->wire.p;
            V rq=h->poleC*z.q+h->poleS*z.p+dq*h->aperture;
            V rp=h->poleC*z.p-h->poleS*z.q+dp*h->aperture;
            r->front=(Pair){rq,rp};
            z=r->second;
            V eq=h->poleC*z.q+h->poleS*z.p+rq*h->aperture;
            V ep=h->poleC*z.p-h->poleS*z.q+rp*h->aperture;
            r->second=(Pair){eq,ep};
            V extra={0},side={0};
            if(k<a->pickups){
                Pair field=pickupPath(a,k,&a->retakePath[k],z,eq,ep,drive,shape,&extra,&side);
                eq=field.q;ep=field.p;
            }
            retake+=(eq*(1.f-h->midLoss)+extra)*retained;
            direct+=(eq*h->directQ+ep*h->directP+side)*retained;
        }
        Pair y=h->pressure;
        V real,imag;
        {
            PRESERVE_PRESSURE_ORDER
            real=h->poleC*y.q+h->poleS*y.p+x*h->aperture;
            imag=h->poleC*y.p-h->poleS*y.q+w*h->aperture;
        }
        h->pressure=(Pair){real,imag};
        if(k<a->pickups){
            Pair field=pickupPath(a,k,&a->pickup[k].state,y,real,imag,drive,shape,&force,&direct);
            real=field.q;imag=field.p;
        }
        force+=real*(1.f-h->midLoss);
        direct+=real*h->directQ+imag*h->directP;
    }
    if(!contact&&a->padLoss>.0001f)catchString(a);
    // On the shortest strings the initial force wave is already
    // represented by the broadband impulse at the bridge. Reduce the
    // separate instantaneous drive that otherwise counts it twice.
    float coherent=a->treble*a->treble;
    a->shear=(sum(shear)*(1-.965f*coherent)+sum(wave)*.965f*coherent)*a->outputGain;
    if(studyAudio){
        a->retakePressure=sum(retake)*a->outputGain;
        a->side=sum(direct)*a->outputGain;
    }
#ifdef MECHANISM_ONLY
    float x;
    {
        // Lane order of the pre-inlining mechanism build (Zig 0.14.1).
        PRESERVE_PRESSURE_ORDER
        x=force[1]+force[3]+force[2]+force[0];
    }
#else
    float x=sum(force);
#endif
    if(a->axialModes)x+=.016f*axial(a);
    return x*a->outputGain;
}
#undef PRESERVE_PRESSURE_ORDER
static inline float undamped(Note *a,float arrive,float friction,float *observed){
    V x={0},y={0};
    for(int k=0;k<a->ends;k++){
        Duplex *h=a->duplex+k;
        Pair z=h->state;
        // Rear bridge and front pressure bar, respectively. These
        // short lengths have no return path into the speaking length.
        float force=k?(.39f*(a->contact?a->force:0)+2.36f*friction):(.84f*arrive+15.2f*a->shear);
        z=(Pair){h->c*z.q+h->s*z.p,h->c*z.p-h->s*z.q+dt*force};
        h->state=z;
        x+=z.p*h->gain;
        // The observation has the same unforced decay as the free segment.
        // Only its basis changes on a repeat. The sympathetic send and
        // the free-segment energy monitor stay in their original units.
        if(a->retained){
            Pair w=h->observed;
            w=(Pair){h->c*w.q+h->s*w.p,h->c*w.p-h->s*w.q+dt*force};
            h->observed=w;
            y+=w.p*h->gain;
        }
    }
    *observed=sum(y);
    return sum(x);
}
// Share the same aperture, preload and pressure law between the
// speaking wires and the loss reflected back into the bridge.
static inline float feltHeight(float opening){
    float u=opening*(.67f/.86f);
    return .005f*u*u*(.30f+.70f*u);
}
static inline float feltClearance(int i){return .000511f-.00000059f*i;}
static inline float feltPressure(float load){return load*(.23f+.77f*load);}
static inline float feltRate(int i){return 35.f+i*.83f;}
static inline int openKey(int i){return note[i].held||i>=71||(sostenuto&&captured[i]);}
// Below the calibrated action level soften the brief impact through
// the bridge. Leave the sustained shear of the wire untouched.
static inline float bridgeImpact(Note *a,float amount){
    float quiet=saturate(1.f-amount/.26f);
    return a->impactGain*(1.f-a->impactTrim*quiet*quiet*(3.f-2.f*quiet));
}
// At forte a high partial can swell back almost to its initial peak
// as the unison comes into phase. Introduce additional dissipation
// after contact, rising over 22 ms then falling away. Applying the
// same factor to both coordinates leaves each wire's phase intact.
// This is an empirical loss term, separate from bridge coupling.
static __attribute__((noinline)) void relaxUpper(Note *a,int n){
    float t=a->age*dt;
    float shape=shoulder(46.f*t)/(1.f+10.f*t*(1.f+5.f*t));
    float amount=a->settling*shape*dt*n;
    for(int k=0;k<a->sounding;k++){
        V keep=1.f-a->upperLoss[k]*amount;
        if(k<a->retained){
            Retake *r=&a->retake[k];
            r->old.q*=keep;r->old.p*=keep;
            r->wire.q*=keep;r->wire.p*=keep;
        }
        for(int j=0;j<a->count;j++){
            Mode *b=&a->string[j][k];
            b->state.q*=keep;b->state.p*=keep;
            b->side.q*=keep;b->side.p*=keep;
        }
    }
}
static inline void renderNote(Note *a,int i,int n){
    const int open=openKey(i);
    if(studyAudio&&a->age==0&&n>0)launch(a,i);
    const float fixedImpact=bridgeImpact(a,actionGain);
    for(int first=0;first<n;first+=STEP){
        int last=first+STEP<n?first+STEP:n,count=last-first;
        float opening=open?1.f:aperture[(first+last-1)/2];
        float target=1.f-opening;
        // Match damperLift in action/pedals.mjs. The lifting range
        // beyond 81% travel already clears the oscillating wires.
        float height=feltHeight(opening);
        // Estimated preload and regulation across the 71 dampers.
        float clearance=feltClearance(i);
        a->padGap=height-clearance;
        float load=saturate(-a->padGap/clearance);
        float full=feltRate(i);
        float damper=full*feltPressure(load);
        float grazing=full*3.65f*opening*(1-load)*saturate(4.8f*target);
        if(target==0)a->release=0;
        else a->release+=dt*count;
        float relax=low(1,(a->release>.020f||target==0?126.f:2.f)*count*dt);
        a->damp+=(damper-a->damp)*relax;
        // The residual transverse polarization is much less constrained
        // once the felt is partly unweighted.
        a->sideLoss+=(damper*(.045f+.955f*load*load)-a->sideLoss)*relax;
        a->padLoss+=(grazing-a->padLoss)*relax;
        a->muteDose+=a->sideLoss*dt*count;
        for(int t=first;t<last;t++){
            float amount=fadeLeft?levels[t][1]:actionGain;
            float impact=fadeLeft?bridgeImpact(a,amount):fixedImpact;
            float tail=saturate((a->life-a->age*dt)*6.f);
            float x=frame(a)*tail;
            // First arrival of the impact at the bridge. This short force
            // history carries *only* the residual broadband excitation.
            // The signed modal reaction already carries its own delay.
            a->pulse[a->travel&4095]=a->contact?a->force:0.f;
            float arrive=a->travel<(uint)a->flight?0.f:a->pulse[(a->travel-a->flight)&4095];
            a->travel++;
            // The pressure wave is spread over a finite bridge footprint.
            // The taper of the felt impulse is strongest in the treble.
            a->load+=a->loadRate*(arrive-a->load);
            a->rim+=a->loadRate*(a->load-a->rim);
            float boardInput=.45f*a->boardGain*low(1,.012f/a->outputGain)*a->shear*tail+(.71f*a->load+.29f*a->rim)*impact;
            // The first pass of the hammer wave excites the short,
            // dense modes of the ribbed plate. No load here after the
            // wave has passed. The steady force has its own projection.
            float incident=arrive+a->footprint*(a->load-arrive);
            if(studyAudio&&(arrive!=0.f||incident>1.e-7f)){
                float packet=dt*a->trim*impact*incident;
                for(int j=0;j<UPPER;j++)field[t][j]+=send[i][j]*packet;
            }
            float friction=0;
            // The keybed and returning action drive a separate low-mass
            // compliance. A force-dependent felt rustle adds attack bandwidth.
            float knock=0;
            if(a->age>=a->bottom&&a->bottom>=0&&a->age-a->bottom<sampleRate*.024f){
                float stop=a->age==a->bottom?a->speed:0;
                a->punch+=a->punchRate*(stop-a->punch);
                a->compression+=a->punchRate*(a->punch-a->compression);
                knock=a->compression;
            }
            // The key returns even when the damper stays up under pedal.
            if(!a->held&&a->keyUp++==(int)(sampleRate*.060f)){
                a->returnLeft=returnLength;
                a->returnKick=.105f*low(1.75f,a->speed);
                a->returnLoad=a->trim*(.55f+.22f*low(2.6f,a->speed));
            }
            // Finish a contact already in progress even on a fast repeat.
            if(a->returnLeft){
                float pulse=returnPulse[--a->returnLeft];
                knock-=a->returnKick*pulse;
                for(int j=0;j<2;j++)bodyDrive[t][RELEASE+j]+=releaseShape[i][j]*(a->returnLoad*pulse);
            }
            if(a->release>.035f&&a->release<=.035f+dt*count&&t==first&&target>0)
                knock-=.045f*load*low(1.75f,a->speed);
            a->bedV+=knock;
            if(knock||a->contact){
                // Integrate the reaction impulse, not its peak force.
                float dv=a->contact?dt*a->force/a->mass:0;
                for(int j=0;j<RAIL;j++)
                    bodyDrive[t][j]+=a->trim*(knock*bottomShape[i][j]+dv*recoilShape[i][j]);
            }
            // The leather backcheck arrests the rebounding hammer. Two
            // passive lags distribute its momentum over the contact. The
            // case receives an acoustic drive only if the key is still down.
            if(a->age==a->caught&&a->held&&!a->contact){
                a->checkRate=1-exp(-dt/(.00050f+.00056f/(1+a->caughtSpeed)));
                a->checkInput=a->mass*a->caughtSpeed*a->checkRate;
            }
            if(a->checkRate>0&&a->age-a->caught<sampleRate*.032f){
                a->checkForce+=a->checkRate*(a->checkInput-a->checkForce);
                a->checkInput*=1-a->checkRate;
                a->checkImpulse+=a->checkForce;
                for(int j=0;j<2;j++)bodyDrive[t][CHECK+j]+=checkShape[i][j]*(a->trim*a->checkForce*a->catchGain);
            }
            float spring=1190+4.7f*i;
            a->bedV-=dt*(a->bed*spring+300*a->bedV);
            a->bed+=dt*spring*a->bedV;
            a->click+=low(1,dt*6400)*(a->bed*noise()-a->click);
            float mech=a->bed+.25f*a->click;
            float body=amount*.0073f*mech;
            boardInput+=body*8.2f;

            if(a->contact){
                // Broad-band part of felt friction, proportional to the
                // changing normal force, excites the board resonators.
                float difference=a->force-a->previous;
                a->previous=a->force;
                a->mechanism+=low(1,24000*dt)*(a->force*noise()-a->mechanism);
                // The stochastic scrape on the front segments follows
                // the same action control as the direct felt noise.
                friction=amount*a->mechanism;
                a->contactNoise+=low(1,dt*3300)*(a->mechanism-a->contactNoise);
                body+=amount*.00063f*a->rustle*(2.45f*a->contactNoise+1.12f*difference)*(1.f-.62f*a->treble);
            }
            float heard=0.f;
            float ends=a->ends?undamped(a,arrive,friction,&heard)*tail:0;
            bridge[t]+=a->trim*(x+body+ends);
            if(a->retained)ends+=(heard*tail-ends)*retakeWeight(a->age*dt);
            boardInput*=a->trim;
#ifndef MECHANISM_ONLY
            // Add the observation only after the sympathetic send.
            x=(x+a->retakePressure*tail)*toneLevel+body*mechanismLevel+ends*duplexLevel;
            float p=a->trim*x;
            sourceField[t]+=p*locationWeight[i];
            concentrated[t]+=p;
#endif
            for(int j=0;j<BOARDS/4;j++)work[t][j]+=project[i][j]*boardInput;
#ifndef MECHANISM_ONLY
            left[t]+=a->trim*(x*a->panL+a->side*tail*toneLevel);
            right[t]+=a->trim*(x*a->panR-a->side*tail*toneLevel);
            // Taper at both ends, including a restrike in a resonating course.
            if((a->broad>0.f||a->oldBroad>0.f)&&a->age*dt<.83f){
                float s=a->age*dt;
                float rise=shoulder(800.f*s);
                float w=a->oldBroad*(1.f-rise)+a->broad*rise*shoulder((.83f-s)*1.72f);
                focused[t]+=w*p;spatial[t]+=w*a->trim*a->side*tail*toneLevel;
            }
            if((a->edge>0.f||a->oldEdge>0.f)&&a->age*dt<.2f){
                float s=a->age*dt;
                float rise=shoulder(800.f*s);
                float w=a->oldEdge*(1.f-rise)+a->edge*rise*shoulder((.2f-s)*8.f);
                edgeDrive[t]+=w*p;
                edgeSide[t]+=w*a->trim*a->side*tail*toneLevel;
            }
#else
            {
                // Round after panning and before trim, as in the full mixer.
                #pragma clang fp reassociate(off)
                x=body*mechanismLevel;
                left[t]+=a->trim*(x*a->panL);
                right[t]+=a->trim*(x*a->panR);
            }
#endif
            a->age++;
        }
        // Hold the slow bridge and polarization terms during impact.
        // This keeps a resting strike identical to the isolated solve.
        if(!a->contact){
            couple(a,count);
            if(a->settling>0.f&&a->age*dt<.85f)relaxUpper(a,count);
        }
        // Drop modes once their contribution is far below the main attack.
        if(!a->contact&&!(first&63)){
            int k=a->sounding-1;
            while(k>0){
                float energy=0;
                for(int j=0;j<a->count;j++){
                    Mode *b=&a->string[j][k];Pair z=b->state;
                    energy+=sum((z.q*z.q+z.p*z.p)*b->gain*b->gain);
                    Pair y=b->side;V g=a->lateral[k].proj*b->gain;
                    energy+=sum((y.p*y.p+y.q*y.q)*g*g);
                }
                Pair r=a->lateral[k].pressure;
                energy+=sum(r.q*r.q+r.p*r.p);
                if(k<a->pickups){
                    Pair z=a->pickup[k].state.fast,v=a->pickup[k].state.slow;
                    Pair y=a->pickup[k].state.front;
                    energy+=sum(y.q*y.q+y.p*y.p);
                    if(a->pickup[k].hasPole)for(int j=0;j<2;j++){
                        y=a->pickup[k].state.plateMotion[j];
                        energy+=.07f*sum(y.q*y.q+y.p*y.p);
                    }
                    if(a->dispersive){
                        y=a->pickup[k].state.late;energy+=sum(y.q*y.q+y.p*y.p);
                        y=a->pickup[k].state.scatter;energy+=sum(y.q*y.q+y.p*y.p);
                    }
                    energy+=.16f*sum(z.q*z.q+z.p*z.p)+.25f*sum(v.q*v.q+v.p*v.p);
                }
                if(energy*a->outputGain*a->outputGain>3.e-14f)break;
                k--;
            }
            a->sounding=k+1;
        }
        if(a->age*dt>a->life||a->muteDose>25.f){a->active=0;break;}
    }
}
static inline void advanceTray(int n){
    float z=tray-sustain,v=travelV;
    startHeight=tray;
    for(int t=0;t<n;t++){
        // Exact flow of y''+2 w y'+w^2(y-target)=0 for a fixed target.
        float b=v+travelRate*z;
        z=(z+dt*b)*travelPole;
        v=(v-dt*travelRate*b)*travelPole;
        float y=saturate(sustain+z);
        // The end stops excite the lyre differently on each stroke.
        if((y<=.15f&&tray>.15f)||(y>=.82f&&tray<.82f)){
            float u=v*(v<0?.090f:.013f);
            for(int j=0;j<2;j++)bodyDrive[t][RELEASE+j]+=u*pedalKick[j];
        }
        tray=y;
        aperture[t]=saturate((y-.14f)/.67f);
    }
    travelV=v;
    if(absval(z)<1.e-5f&&absval(v)<.001f)settleTray();
}
static inline void updateHarp(int n){
    connections=0;
    V resistance[BOARDS/4]={{0}};
    for(int i=0;i<88;i++){
        int j=i%4;
        int free=openKey(i);
        float open=free?1.f:aperture[n/2];
        // The wires remain attached to the bridge when the felt lands.
        // Active courses use the smoothed force of the actual returning
        // pad. For resting wires take the static contact at this tray height.
        float load=saturate(1.f-feltHeight(open)/feltClearance(i));
        float weight=free?0.f:(note[i].active?saturate(note[i].damp/feltRate(i)):feltPressure(load));
        int lift=!free&&startHeight<liftHeight[i]&&tray>=liftHeight[i];
        float m=1-(1-open)*dt*52;
        float gain=(note[i].active?.035f:1.f)*open*dt;
        for(int mode=0;mode<SYMPATHETIC;mode++){
            int k=i/4+22*mode;
            Resonators *h=&harp[k];
            // The last fraction of the static displacement unloads
            // as each damper clears. Its sign depends on mode shape.
            if(lift)h->q[j]+=(fadeLeft?levels[n/2][1]:actionGain)*liftShape[k][j]*saturate(travelV*.04f);
            h->c[j]=m*harpC[k][j];h->s[j]=m*harpS[k][j];
            Link *e=&links[SYMPATHETIC*i+mode];
            if(e->wire){
                if(weight>0.f)resistance[e->plate-board]+=e->drag*weight;
                if(open>0.f&&!note[i].active){
                    // Exact half-angle rotation, written with a Cayley
                    // transform. Never add the active course a second time.
                    float t=.5f*open*e->angle;
                    e->sine=(2*t)/(1+t*t);
                    e->omc=-t*e->sine;
                    if(studyAudio){
                        e->qL=openL[k][j];e->qR=openR[k][j];
                        e->pL=sum(e->u*e->plate->gainL);e->pR=sum(e->u*e->plate->gainR);
                    }
                    connected[connections++]=e;
                }
                harpDrive[k][j]=0.f;
            }else{
                // The diffuse continuation above the plate cutoff.
                harpDrive[k][j]=gain*(mode==0?2.62f:mode==1?1.16f:.66f);
            }
        }
    }
    // A diagonal correction to the plate poles, shared by both
    // microphone paths. Limit the added rate on near coincidences.
    // Always a contraction. A fully clear harp restores the bare poles.
    for(int i=0;i<BOARDS/4;i++){
        V k=resistance[i];
        V loss=1.f-dt*k/(1.f+k*(1.f/18.f));
        board[i].c=bareC[i]*loss;
        board[i].s=bareS[i]*loss;
    }
}
// Equal and opposite work at a contact. A Givens rotation of the
// string coordinate and projected plate velocity preserves their
// squared norm. The orthogonal part of the plate does not change.
static inline void exchange(void){
    float l=0.f,r=0.f,a=0.f,b=0.f;
    for(int j=0;j<connections;j++){
        Link *e=connected[j];
        float q=*e->wire;
        V p=e->plate->p;
        float v=sum(e->u*p);
        float dp=e->omc*v+e->sine*q;
        e->plate->p=p+e->u*dp;
        {
            // Keep exchange rounding identical with and without the mic tap.
            #pragma clang fp reassociate(off)
            *e->wire=q+(e->omc*q-e->sine*v);
        }
        if(studyAudio){
            float dq=*e->wire-q;
            l+=dq*e->qL;r+=dq*e->qR;
            a+=dp*e->pL;b+=dp*e->pR;
        }
    }
    qJumpL=l;qJumpR=r;pJumpL=a;pJumpR=b;
}
static inline void radiation(int t,float *l,float *r){
    V a={0},b={0};
    float x=bridge[t];
    for(int i=0;i<BOARDS/4;i++){
        Resonators *h=&board[i];
        V p=h->p*h->c-h->q*h->s+work[t][i]*dt;
        h->q=h->c*h->q+h->s*h->p;h->p=p;
    }
    for(int i=0;i<SYMPATHETIC*22;i++){
        Resonators *h=&harp[i];
        V p=h->p*h->c-h->q*h->s+harpDrive[i]*x;
        h->q=h->c*h->q+h->s*h->p;h->p=p;
        if(studyAudio){
            a+=p*h->gainL+h->q*openL[i];b+=p*h->gainR+h->q*openR[i];
        }
    }
#ifndef MECHANISM_ONLY
    // The harp is observed immediately before the exchange, the plate
    // immediately after. Spread each signed projected increment over its
    // own exchange interval. The ramp has zero sum and leaves the actual
    // instrument state and inter-mode energy transfer unchanged.
    float centre=.5f*(exchangeStep-1);
    float w=(centre-exchangePhase)/exchangeStep;
    float dl=w*qJumpL,dr=w*qJumpR;
#endif
    if(++exchangePhase>=exchangeStep){
        exchangePhase=0;
        exchange();
    }
#ifndef MECHANISM_ONLY
    for(int i=0;i<BOARDS/4;i++){
        Resonators *h=&board[i];
        a+=h->p*h->gainL+phaseL[i]*h->q;b+=h->p*h->gainR+phaseR[i]*h->q;
    }
    w=(centre-exchangePhase)/exchangeStep;
    *l+=ringLevel*(sum(a)-dl-w*pJumpL);
    *r+=ringLevel*(sum(b)-dr-w*pJumpR);
    if(caseLevel!=ringLevel){
        a=b=(V){0};
        for(int i=0;i<BOARDS/4;i++){
            Resonators* h=&board[i];
            Pair* z=&unloaded[i];
            V p=z->p*h->c-z->q*h->s+work[t][i]*dt;
            z->q=h->c*z->q+h->s*z->p;z->p=p;
            a+=p*h->gainL+phaseL[i]*z->q;b+=p*h->gainR+phaseR[i]*z->q;
        }
        *l+=(caseLevel-ringLevel)*sum(a);*r+=(caseLevel-ringLevel)*sum(b);
    }
    V upper={0};
    for(int j=0;j<UPPER;j++){
        V s=airborne[j],z=__builtin_shufflevector(s,s,1,0,3,2);
        s=upperC[j]*s+upperS[j]*z+field[t][j];
        field[t][j]=(V){0};
        airborne[j]=s;
        upper+=s;
    }
    *l+=caseLevel*upper[1];*r+=caseLevel*upper[3];
#endif
    a=b=(V){0};
    for(int j=0;j<FRAME;j++){
        Resonators *h=&bodyModes[j];
        V p=h->p*h->c-h->q*h->s+bodyDrive[t][j];
        h->q=h->c*h->q+h->s*h->p;h->p=p;
        bodyDrive[t][j]=(V){0};
        a+=h->gainL*p;b+=h->gainR*p;
    }
    uint arrival=(frameIndex-frameDelay)&511;
    framePath[0][frameIndex&511]=sum(a);
    framePath[1][frameIndex&511]=sum(b);
    *l+=actionGain*mechanismLevel*framePath[0][arrival];
    *r+=actionGain*mechanismLevel*framePath[1][arrival];
    frameIndex++;
}
// A short all-pass chain decorrelates the return before the long paths.
// Unit magnitude at every frequency. Signs alternate between channels.
static inline float scatterStep(int i,float x,float k){
    float s=diffusion[i][(idx-taps[i])&4095];
    float y=s-k*x;
    diffusion[i][idx&4095]=x+k*y;
    return y;
}
// Lid and floor images lead the close field. Sixteen later arrivals
// and the differently filtered, cross-fed delay lines build the room.
// The matrix is H16/4. Its orthogonality keeps the feedback passive.
static inline float imageField(int ear){
    float pressure=0;
    for(int j=0;j<4;j++){
        Ray *row=rays[j][ear];
        const float *history=source[j];
        float part=0;
        for(int i=0;i<rayCount[j][ear];i++){
            int t=idx-row[i].n;
            part+=history[t&(RING-1)]*row[i].a+history[(t-1)&(RING-1)]*row[i].b;
        }
        pressure+=part;
    }
    return pressure;
}
static inline void space(int t,float *l,float *r){
    fieldStarted=1;
    if(venue!=venueTarget){
        venue+=changing*(venueTarget-venue);
        if(absval(venue-venueTarget)<.0001f)venue=venueTarget;
    }
    // Keep valid history in both rooms so old attacks cannot reappear
    // on switching back to the hall. The broad residual radiates from
    // the whole soundboard. Each note is localized at its own bridge.
    V z=sourceField[t]+(V){.31f,.52f,.56f,.41f}*(.5f*(*l+*r)-concentrated[t]);
    for(int i=0;i<4;i++)source[i][idx]=z[i];
    if(venue>0.f){
        for(int k=0;k<2;k++){
            float y=imageField(k);
            sky[k]+=dull*(y-sky[k]);
            gallery[k]+=dull*(sky[k]-gallery[k]);
        }
    }else sky[0]=sky[1]=gallery[0]=gallery[1]=0;
    float a=*l,b=*r;
    early[0][idx]=a;early[1][idx]=b;
    roof[0]+=dull*(early[1][(idx-taps[0])&(RING-1)]-roof[0]);
    roof[1]+=dull*(early[0][(idx-taps[1])&(RING-1)]-roof[1]);
    // Keep the original reference pair at .38 on stage. The close
    // cross-ear image must also fade to silence at zero reflections.
    float near=low(1.f,room/.38f)*(1.f-.58f*venue);
    *l+=near*.134f*roof[0];*r+=near*.132f*roof[1];
    float x[ECHOES],p=0,q=0;
    for(int i=0;i<ECHOES;i++){
        float y=history[i][(idx-delay[i])&(RING-1)];
        lp[i]+=hf*(y-lp[i]);
        x[i]=(lp[i]+(air[i]+venue*carryH[i])*(y-lp[i]))*(decay[i]+venue*carryL[i]);
        float v=early[(i>>1)&1][(idx-reflection[i])&(RING-1)]*earlyGain[i];
        float arrival=x[i]*returnSign[i]+v*(1.f-.74f*venue);
        if(i&1)p+=arrival;else q+=arrival;
    }
    a+=venue*.25f*gallery[0];b+=venue*.25f*gallery[1];
    float feedL=scatterStep(4,scatterStep(2,scatterStep(0,a,.67f),-.65f),.57f);
    float feedR=scatterStep(5,scatterStep(3,scatterStep(1,b,-.66f),.64f),.54f);
    for(int j=1;j<ECHOES;j*=2)for(int i=0;i<ECHOES;i+=j*2)for(int k=i;k<i+j;k++){
        float u=x[k],v=x[k+j];x[k]=u+v;x[k+j]=u-v;
    }
    for(int i=0;i<ECHOES;i++)
        history[i][idx]=.25f*x[i]+.254f*diffSign[i]*((i&2)?feedL:feedR);
    idx=(idx+1)&(RING-1);
    // The larger room admits more upper partials. Attenuate the low
    // register on the return only, outside the feedback network.
    float pole=dull+venue*(airPole-dull);
    light[0]+=pole*(p-light[0]);light[1]+=pole*(q-light[1]);
    float level=room/(1+.34f*room);
    // Leave a quieter diffuse halo under the early reflections at
    // moderate settings. Keep the full hall available at maximum.
    float tail=1.f+venue*(room-.45f);
    float wetL=tail*light[0]+venue*.89f*gallery[0];
    float wetR=tail*light[1]+venue*.89f*gallery[1];
    roomBass[0]+=bassPole*(wetL-roomBass[0]);
    roomBass[1]+=bassPole*(wetR-roomBass[1]);
    *l+=level*(wetL-venue*.61f*roomBass[0]);
    *r+=level*(wetR-venue*.61f*roomBass[1]);
}
// A one-way tap after the soundboard has exchanged momentum with the
// strings. Keep actual signed q samples for slow inspection. This must
// never split an integration block or feed back into the sound.
enum { plateRows=256, plateStride=6 };
static V plateHistory[plateRows][BOARDS/4];
static uint plateClock;
static int readingPlate;
EXPORT float *plateWatch(int enabled){
    readingPlate=enabled;
    plateClock=0;
    return (float*)plateHistory;
}
EXPORT uint plateFrames(){return plateClock;}
EXPORT int plateModes(){return BOARDS;}
EXPORT int plateStep(){return plateStride;}
EXPORT int plateLength(){return plateRows;}
EXPORT void render(int n){
    for(int i=0;i<n;i++)focused[i]=spatial[i]=edgeDrive[i]=edgeSide[i]=left[i]=right[i]=bridge[i]=0;
    for(int t=0;t<n;t++)for(int j=0;j<BOARDS/4;j++)work[t][j]=(V){0};
    for(int i=0;i<n;i++){sourceField[i]=(V){0};concentrated[i]=0;}
    if(fadeLeft)interpolateLevels(n);
    advanceTray(n);updateHarp(n);
    if(workSlow>1.e-12f){
        for(int t=0;t<n;t++){workFast*=workFastStep;workSlow*=workSlowStep;}
    }else workSlow=workFast=0;
    // Latch once after time advances. All strikes at the same sample
    // see the same prior activity, even in a large chord.
    workRecent=high(0.f,workSlow-workFast);
    silentFrames+=n;
    for(int i=0;i<88;i++)if(note[i].active){renderNote(&note[i],i,n);silentFrames=0;}
    int ready=studyAudio?precomputeArrivals(n):0;
    for(int t=0;t<n;t++){
        float l=left[t],r=right[t];
        if(fadeLeft){
            room=levels[t][0];actionGain=levels[t][1];master=levels[t][2];
        }
        radiation(t,&l,&r);
#ifndef MECHANISM_ONLY
        plateArrival(t,ready,&l,&r);
        float directL=l,directR=r;
        space(t,&l,&r);
#endif
        if(readingPlate && ++plateClock%plateStride==0){
            V *row=plateHistory[(plateClock/plateStride-1)%plateRows];
            for(int j=0;j<BOARDS/4;j++)row[j]=board[j].q;
        }
        // Below the aperture's transition, long waves reach the
        // microphones more nearly in phase. Preserve exact mono sum.
        lowSide+=shelf*(.5f*(l-r)-lowSide);
        l-=.713f*lowSide;r+=.713f*lowSide;
#ifndef MECHANISM_ONLY
        seating(t,&l,&r,directL,directR);
#endif
        hiL+=(l-hiL)*clockHz;hiR+=(r-hiR)*clockHz;
        l=(l-hiL)*master;r=(r-hiR)*master;
        float gain=linkedGain(l,r);
        left[t]=l*gain;right[t]=r*gain;
    }
    if(fadeLeft){
        fadeLeft-=n;
        if(fadeLeft<=0)controls(fadeTo[0],fadeTo[1],fadeTo[2]);
    }
}
EXPORT float *output(int channel){return channel==0?left:right;}
EXPORT float diagnostic(int i,int k){
    Note *a=&note[i];
    switch(k){
        case 0:return a->last*dt;
        case 1:return high(0,-a->lastV);
        case 2:return a->peak;
        case 3:return a->initial;
        case 4:return a->energy;
        case 5:return a->impacts;
        case 6:return a->active;
        case 7:return a->sounding;
        case 8:return a->force;
        case 9:return a->x;
        case 10:return a->lastX;
        case 11:return a->energyRegister;
        case 12:return a->damp;
        case 13:return openKey(i);
        case 14:{
            V p={0};
            for(int j=0;j<a->count;j++)for(int g=0;g<a->groups;g++){
                Pair z=a->string[j][g].state;
                p+=z.q*z.q+z.p*z.p;
            }
            return .5f*a->modalMass*sum(p);
        }
        case 15:return .5f*a->mass*a->v*a->v+9.80665f*a->mass*a->x;
        case 16:return a->held;
        case 17:return a->age*dt;
        case 18:return sustain;
        case 19:return soft;
        case 20:return sostenuto;
        case 21:return a->bottom*dt;
        case 22:case 23:{
            Pair v=a->duplex[k-22].state;
            return sum(v.p*v.p+v.q*v.q);
        }
        case 24:return a->flight*dt;
        case 25:return a->patches[0][0];
        case 27:return tray;
        case 28:return travelV;
        case 29:return a->firstWire;
        case 30:return .5f*sum(a->shaft.q*a->shaft.q+a->shaft.p*a->shaft.p);
        case 31:return a->travelAcross;
        case 32:return a->trim;
        case 33:return a->padGap;
        case 34:return a->padLoss;
        case 35:return a->sideLoss;
        case 36:return a->workOnPads;
        case 37:return a->caught<0?-1.f:a->caught*dt;
        case 38:return a->caughtSpeed;
        case 39:return a->checkImpulse;
        case 40:return a->speed;
        case 41:return a->shading;
        case 26:{
            float energy=0;
            for(int j=0;j<a->count;j++){
                Pair z=a->string[j][0].state;
                energy+=z.q[0]*z.q[0]+z.p[0]*z.p[0];
            }
            return .5f*a->modalMass*energy;
        }
    }
    return 0;
}
EXPORT void reset(){
    workSlow=workFast=workRecent=0;
    if(fadeLeft)controls(fadeTo[0],fadeTo[1],fadeTo[2]);
    for(int i=0;i<88;i++)note[i].active=note[i].held=0;
#ifndef MECHANISM_ONLY
    clear(history,sizeof(history));clear(early,sizeof(early));clear(lp,sizeof(lp));
    clear(diffusion,sizeof(diffusion));clear(light,sizeof(light));clear(roof,sizeof(roof));
    clear(&edge,sizeof(edge));clearWaves();
    clear(roomBass,sizeof(roomBass));clear(&audience,sizeof(audience));
    irReset();
    clear(source,sizeof(source));clear(sky,sizeof(sky));clear(gallery,sizeof(gallery));
#endif
    venue=venueTarget;seat=seatTarget;fieldStarted=0;
    exchangePhase=0;qJumpL=qJumpR=pJumpL=pJumpR=0;clear(unloaded,sizeof(unloaded));
    for(int i=0;i<BOARDS/4;i++)board[i].q=board[i].p=(V){0};
#ifndef MECHANISM_ONLY
    clear(airborne,sizeof(airborne));
#endif
    clear(framePath,sizeof(framePath));frameIndex=0;
    for(int i=0;i<FRAME;i++)bodyModes[i].q=bodyModes[i].p=(V){0};
    for(int i=0;i<SYMPATHETIC*22;i++)harp[i].q=harp[i].p=(V){0};
    tray=travelV=0;hiL=hiR=lowSide=0;idx=0;seed=59601;silentFrames=0;soft=sostenuto=0;sustain=0;
}
// Run an isolated collision for regulation analysis without advancing the room.
EXPORT void traceOn(int enabled){inspecting=enabled;}
EXPORT float *traceShape(){return (float*)shapes;}
EXPORT int traceModes(int i){return note[i].groups*4;}
EXPORT void probe(int i,float speed){
    // Diagnostics describe the full mechanical gesture. The player
    // limits impact speed only when synthesizing the audible response.
    if(i<0||i>=88||!(speed>0))return;
    note[i].active=0;strikeNote(i,speed,speed,1.f);
    Note* a=&note[i];
    while(a->contact){
        collision(a);
        if(a->age<1024){
            float* p=trace[a->age];
            p[0]=a->force;p[1]=a->deflection;p[2]=a->v;p[3]=midpoint;
        }
        a->age++;
    }
    a->active=a->held=0;inspecting=0;
}

EXPORT float* traceWork(){return ledger[0];}
EXPORT float* traceAngles(){return traceLean[0];}
EXPORT float* traceData(){return trace[0];}
EXPORT float ringEnergy(int i,int mode){
    Resonators *h=&harp[i/4+22*mode];int j=i%4;
    return h->q[j]*h->q[j]+h->p[j]*h->p[j];
}
EXPORT int paired(){return connections;}
EXPORT float boardEnergy(int i){
    Resonators *r=&board[i/4];int j=i%4;
    return r->p[j]*r->p[j]+r->q[j]*r->q[j];
}
// Stop iterating a silent room a few seconds after the last active course.
EXPORT int quiet(){
    for(int i=0;i<88;i++)if(note[i].active)return 0;
    return silentFrames>5*sampleRate;
}
