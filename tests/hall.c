// Test-only access to the same feedback delay network and early reflections.
#include "../src/audio/core.c"

EXPORT int reflectionPathCount(void){
    int total=0;
    for(int i=0;i<4;i++)for(int k=0;k<2;k++)total+=rayCount[i][k];
    return total;
}
EXPORT float fieldMix(void){return venue;}
EXPORT float stored(void){
    float value=0;
    for(int i=0;i<4;i++)for(int j=0;j<RING;j++)value+=absval(source[i][j]);
    return value;
}
EXPORT void responseBlock(int frames,int first){
    for(int i=0;i<frames;i++){
        float l=first&&i==0?1.f:0.f,r=l;
        sourceField[i]=(V){0};
        concentrated[i]=0;
        space(i,&l,&r);
        left[i]=l;right[i]=r;
    }
}

// Expose only the impulse test here. The worklet has no separate audio path.
EXPORT void concertImpulse(int frames,int input){
    for(int i=0;i<frames;i++)
        irStep(i==0&&input==0,i==0&&input==1,left+i,right+i);
}
