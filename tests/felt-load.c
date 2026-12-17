// Observe the real and imaginary parts of the actual plate poles.
#include "../src/audio/core.c"

EXPORT float coefficient(int mode,int index){
    int i=mode/4,j=mode%4;
    if(index==0)return bareC[i][j];
    if(index==1)return bareS[i][j];
    if(index==2)return board[i].c[j];
    return board[i].s[j];
}
