// This probe excludes free propagation and drive. The operator splitting
// the two polarizations and rotating the common coordinates runs unaltered.
#include "../src/audio/core.c"
static double norm(Pair z){
    double e=0;
    for(int l=0;l<4;l++){
        e+=(double)z.q[l]*z.q[l]+(double)z.p[l]*z.p[l];
    }
    return e;
}
EXPORT double polEnergy(int i,int branch){
    Note *a=&note[i];
    double e=0;
    for(int j=0;j<a->count;j++)for(int k=0;k<a->sounding;k++){
        Mode *b=&a->string[j][k];
        if(branch!=2)e+=norm(b->state);
        if(branch!=1)e+=norm(b->side);
    }
    return .5*a->modalMass*e;
}
EXPORT void seedPol(int i,int lossy,int rich){
    Note *a=&note[i];
    a->sounding=a->groups;
    a->energyRegister=0;
    for(int k=0;k<a->sounding;k++){
        if(!lossy)a->loss[k]=(V){0};
        for(int j=0;j<a->count;j++){
            Mode *b=&a->string[j][k];
            b->state=b->side=(Pair){0};
            for(int l=0;l<4;l++)if(b->invW[l]){
                double x=(1+4*k+l)*1.35+.13*i+1.91*j;
                b->state.p[l]=cos(x);
                b->state.q[l]=sin(1.24*x);
                if(rich){
                    b->side.p[l]=sin(2.6*x);
                    b->side.q[l]=cos(1.3*x);
                }
            }
        }
    }
    a->energyRegister=polEnergy(i,0);
}
EXPORT double evolve(int i,int block,int n){
    for(int k=0;k<n;k++)couple(&note[i],block);
    return polEnergy(i,0);
}
