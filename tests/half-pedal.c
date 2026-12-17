// Isolated crest contact. Start with energy in just one normal mode.
#include "../src/audio/core.c"
EXPORT float padExperiment(int i,int wire,int mode,float gap,int cycles){
    Note *a=&note[i];
    for(int j=0;j<a->count;j++){
        for(int k=0;k<a->groups;k++)a->string[j][k].state=(Pair){0};
    }
    a->padLoss=115;
    a->padGap=gap;
    a->workOnPads=0;
    a->sounding=a->groups;
    Pair *z=&a->string[wire][mode/4].state;
    z->q[mode%4]=z->p[mode%4]=.5f;
    for(int j=0;j<cycles;j++)catchString(a);
    return diagnostic(i,14);
}
EXPORT float transferred(int i,int mode){
    Note *a=&note[i];
    V other={0};
    for(int j=0;j<a->count;j++)for(int k=0;k<a->sounding;k++){
        Pair u=a->string[j][k].state;
        if(mode/4==k)u.p[mode%4]=0;
        other+=u.p*u.p;
    }
    return .5f*a->modalMass*sum(other);
}
