#ifndef OPEN_GRAND_IR_H
#define OPEN_GRAND_IR_H

// Two-in, two-out wet convolution. Kernels at 24 kHz, interleaved
// LL, LR, RL, RR, 10 ms leading silence, up to 1.55 s including silence.
// Single instance per module. All persistent state lives in linear memory.
// Only irInit needs the input buffer or calls out to the math library.
extern double sin(double), cos(double);
enum {
    IR_RATE=24000, IR_MAX=37200, IR_BLOCK=128, IR_N=2*IR_BLOCK,
    IR_PARTS=(IR_MAX-1)/IR_BLOCK, IR_BINS=IR_BLOCK/4+1,
    IR_HALF=56, IR_UP=2*IR_HALF, IR_DOWN=IR_UP*8+8,
    IR_UP_PHASES=147, IR_DOWN_PHASES=80, IR_GRID=64
};
typedef float IrVec __attribute__((vector_size(16)));
typedef union { IrVec v[IR_BINS]; float f[4*IR_BINS]; } IrAxis;
typedef struct { IrAxis lr,li,rr,ri; } IrSpec;
typedef struct { float l,r; } IrPair;
static IrSpec irKernel[IR_PARTS][2],irPast[IR_PARTS],irMix;
static IrPair irInput[IR_BLOCK],irOutput[IR_BLOCK],irTail[IR_BLOCK];
static IrPair irTwiddle[IR_BLOCK],irWork[IR_N];
static unsigned char irReverse[IR_N];
static int irParts,irHead,irValid,irPending,irIndex;

// Complex radix-2 FFT. Callers load the scratch array in bit-reversed
// order, packing both real channels into a single complex transform.
// Keep one compact transform. Fully unrolling the stages roughly quadruples
// the WebAssembly binary, adding work to module compilation and first use.
static __attribute__((noinline)) void irFFT(void){
#if defined(__clang__)
#pragma clang loop unroll(disable)
#endif
    for(int half=1,step=IR_BLOCK;half<IR_N;half*=2,step/=2){
        for(int j=0;j<half;j++){
            IrPair w=irTwiddle[j*step];
            for(int k=j;k<IR_N;k+=2*half){
                IrPair a=irWork[k],b=irWork[k+half];
                float re=b.l*w.l-b.r*w.r,im=b.l*w.r+b.r*w.l;
                irWork[k]=(IrPair){a.l+re,a.r+im};
                irWork[k+half]=(IrPair){a.l-re,a.r-im};
            }
        }
    }
}
static void irForward(IrSpec *out){
    for(int i=0;i<IR_BLOCK;i++){
        int j=irReverse[i];
        irWork[j]=irInput[i];
        irWork[j+1]=(IrPair){0,0};
    }
    irFFT();
    for(int i=0;i<=IR_BLOCK;i++){
        IrPair a=irWork[i],b=irWork[(-i)&(IR_N-1)];
        out->lr.f[i]=.5f*(a.l+b.l);out->li.f[i]=.5f*(a.r-b.r);
        out->rr.f[i]=.5f*(a.r+b.r);out->ri.f[i]=.5f*(b.l-a.l);
    }
}
static void irInverse(void){
    // Conjugate the packed spectrum, transform, then undo conjugation.
    for(int i=0;i<=IR_BLOCK;i++){
        float a=irMix.lr.f[i],b=irMix.li.f[i],c=irMix.rr.f[i],d=irMix.ri.f[i];
        irWork[irReverse[i]]=(IrPair){a-d,-b-c};
        irWork[irReverse[(-i)&(IR_N-1)]]=(IrPair){a+d,b-c};
    }
    irFFT();
    for(int i=0;i<IR_BLOCK;i++){
        IrPair a=irWork[i],b=irWork[i+IR_BLOCK];
        irOutput[i]=(IrPair){irTail[i].l+a.l/IR_N,irTail[i].r-a.r/IR_N};
        irTail[i]=(IrPair){b.l/IR_N,-b.r/IR_N};
    }
}
static inline void irAccumulate(int part){
    int pos=irHead-part;
    const IrSpec *x=&irPast[pos<0?pos+irParts:pos];
    const IrSpec *a=&irKernel[part][0],*b=&irKernel[part][1];
    for(int i=0;i<IR_BINS;i++){
        IrVec l=x->lr.v[i],m=x->li.v[i],r=x->rr.v[i],s=x->ri.v[i];
        irMix.lr.v[i]+=l*a->lr.v[i]-m*a->li.v[i]+r*b->lr.v[i]-s*b->li.v[i];
        irMix.li.v[i]+=m*a->lr.v[i]+l*a->li.v[i]+s*b->lr.v[i]+r*b->li.v[i];
        irMix.rr.v[i]+=l*a->rr.v[i]-m*a->ri.v[i]+r*b->rr.v[i]-s*b->ri.v[i];
        irMix.ri.v[i]+=m*a->rr.v[i]+l*a->ri.v[i]+s*b->rr.v[i]+r*b->ri.v[i];
    }
}
static void irZeroMix(void){
    for(int i=0;i<IR_BINS;i++){
        irMix.lr.v[i]=irMix.li.v[i]=irMix.rr.v[i]=irMix.ri.v[i]=(IrVec){0};
    }
}
static IrPair irTick(float l,float r){
    // Compute older (usually quieter) products first. Spread them across
    // the incoming block. Only partition zero needs the latest transform.
    IrPair wet=irOutput[irIndex];
    irInput[irIndex++]=(IrPair){l,r};
    int todo=irValid-(irIndex*irValid)/IR_BLOCK;
    while(irPending>todo)irAccumulate(irPending--);
    if(irIndex==IR_BLOCK){
        irForward(&irPast[irHead]);
        irAccumulate(0);
        irInverse();
        irZeroMix();
        if(++irHead==irParts)irHead=0;
        if(irValid+1<irParts)irValid++;
        irPending=irValid;
        irIndex=0;
    }
    return wet;
}

// The rational clock counts host and kernel samples in the same units.
// Store every polyphase row for the common rates, including the 44.1 kHz
// family. For longer cycles use 4-point Lagrange interpolation on a grid.
static int irRise,irPeriod,irPhase,irTaps,irInPos,irOutPos;
static float irDown[IR_DOWN_PHASES*IR_DOWN],irUp[IR_UP_PHASES*IR_UP];
static float irDryL[2*IR_DOWN],irDryR[2*IR_DOWN],irWetL[2*IR_UP],irWetR[2*IR_UP];
static double irSinc(double x){
    // Kaiser beta 11.5, cutoff 53/56 of kernel Nyquist. The analysis and
    // synthesis filters share the transition band. Each row has unit DC.
    double u=x/IR_HALF;
    if(u<=-1 || u>=1)return 0;
    double t=(11.5*11.5/4)*(1-u*u),term=1,w=1;
    for(int k=1;k<=22;k++){term*=t/(k*k);w+=term;}
    double a=3.14159265358979323846*x;
    return w*(__builtin_fabs(a)<1e-8?53./56.:sin(a*(53./56.))/a);
}
static void irBuildRows(float *table,int taps,int phases,int capacity,double spacing,int sign){
    int exact=phases<=capacity;
    int rows=exact?phases:IR_GRID+3;
    for(int i=0;i<rows;i++){
        double p=exact?(double)i/phases:(double)(i-1)/IR_GRID;
        double sum=0;
        for(int j=0;j<taps;j++){
            double h=irSinc((j+sign*p)*spacing-IR_HALF);
            sum+=h;table[j]=(float)h;
        }
        float g=(float)(1/sum);
        for(int j=0;j<taps;j++)table[j]*=g;
        table+=taps;
    }
}
static inline IrVec irLoad(const float *p){
    IrVec a;
    __builtin_memcpy(&a,p,sizeof(a));
    return a;
}
static inline float irHorizontal(IrVec x){return (x[0]+x[2])+(x[1]+x[3]);}
static inline IrPair irFilter(const float *l,const float *r,const float *table,
                              int taps,int phases,int capacity){
    IrVec a={0},b={0};
    if(phases<=capacity){
        const float *h=table+irPhase*taps;
        IrVec c={0},d={0};
        for(int j=0;j<taps;j+=8){
            IrVec g=irLoad(h+j),k=irLoad(h+j+4);
            a+=g*irLoad(l+j);b+=g*irLoad(r+j);
            c+=k*irLoad(l+j+4);d+=k*irLoad(r+j+4);
        }
        a+=c;b+=d;
    }else{
        int num=irPhase*IR_GRID,i=num/phases;
        float t=(float)(num-i*phases)/phases;
        float w0=-t*(t-1)*(t-2)/6,w1=(t+1)*(t-1)*(t-2)/2;
        float w2=-(t+1)*t*(t-2)/2,w3=(t+1)*t*(t-1)/6;
        const float *h=table+i*taps;
        for(int j=0;j<taps;j+=4){
            IrVec g=w0*irLoad(h+j)+w1*irLoad(h+j+taps)
                   +w2*irLoad(h+j+2*taps)+w3*irLoad(h+j+3*taps);
            a+=g*irLoad(l+j);b+=g*irLoad(r+j);
        }
    }
    return (IrPair){irHorizontal(a),irHorizontal(b)};
}
static void irReset(void){
    irHead=irValid=irPending=irIndex=irPhase=irInPos=irOutPos=0;
    irZeroMix();
    for(int i=0;i<IR_BLOCK;i++)irTail[i]=irOutput[i]=(IrPair){0,0};
    // Each ring counts down from zero. Only the second copy is read
    // before the first wrap. Spectra older than irValid are unreachable.
    for(int i=irTaps;i<2*irTaps;i++)irDryL[i]=irDryR[i]=0;
    for(int i=IR_UP;i<2*IR_UP;i++)irWetL[i]=irWetR[i]=0;
}
static void irInit(const float *interleaved,int frames,int rate){
    // Start the kernel earlier by precisely the block delay and the two
    // filter half-widths. At native rate there are no resampling filters.
    int offset=IR_BLOCK+(rate==IR_RATE?0:2*IR_HALF);
    irParts=irTaps=0;
    if(!interleaved || frames<=offset || frames>IR_MAX || rate<IR_RATE || rate>8*IR_RATE){
        irReset();return;
    }
    int g=rate;
    for(int b=IR_RATE;b;){int rem=g%b;g=b;b=rem;}
    irRise=IR_RATE/g;irPeriod=rate/g;
    if(irRise!=irPeriod){
        irTaps=((IR_UP*rate+IR_RATE-1)/IR_RATE+8)&~7;
        irBuildRows(irDown,irTaps,irRise,IR_DOWN_PHASES,(double)IR_RATE/rate,-1);
        irBuildRows(irUp,IR_UP,irPeriod,IR_UP_PHASES,1,1);
    }
    for(int i=0;i<IR_N;i++){
        int rev=0;
        for(int bit=1;bit<IR_N;bit*=2)rev=2*rev+!!(i&bit);
        irReverse[i]=(unsigned char)rev;
    }
    for(int i=0;i<IR_BLOCK;i++){
        double a=-6.2831853071795864769*i/IR_N;
        irTwiddle[i]=(IrPair){(float)cos(a),(float)sin(a)};
    }
    irParts=(frames-offset+IR_BLOCK-1)/IR_BLOCK;
    for(int p=0;p<irParts;p++)for(int ch=0;ch<2;ch++){
        for(int j=0;j<IR_BLOCK;j++){
            int i=offset+p*IR_BLOCK+j;
            if(i<frames){
                const float *x=interleaved+4*i+2*ch;
                irInput[j]=(IrPair){x[0],x[1]};
            }else irInput[j]=(IrPair){0,0};
        }
        irForward(&irKernel[p][ch]);
    }
    irReset();
}
static inline void irStep(float l,float r,float *wetLeft,float *wetRight){
    IrPair wet={0};
    if(irParts){
        if(irPeriod==irRise)wet=irTick(l,r);
        else{
            if(--irInPos<0)irInPos=irTaps-1;
            irDryL[irInPos]=irDryL[irInPos+irTaps]=l;
            irDryR[irInPos]=irDryR[irInPos+irTaps]=r;
            if(irPhase<irRise){
                IrPair x=irFilter(irDryL+irInPos,irDryR+irInPos,irDown,irTaps,irRise,IR_DOWN_PHASES);
                IrPair y=irTick(x.l,x.r);
                if(--irOutPos<0)irOutPos=IR_UP-1;
                irWetL[irOutPos]=irWetL[irOutPos+IR_UP]=y.l;
                irWetR[irOutPos]=irWetR[irOutPos+IR_UP]=y.r;
            }
            wet=irFilter(irWetL+irOutPos,irWetR+irOutPos,irUp,IR_UP,irPeriod,IR_UP_PHASES);
            irPhase+=irRise;
            if(irPhase>=irPeriod)irPhase-=irPeriod;
        }
    }
    *wetLeft=wet.l;*wetRight=wet.r;
}
#endif
