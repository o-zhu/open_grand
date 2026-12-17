// Test-only access to the production static exchange kernel. Compile a
// separate wasm module. No copy of the rotation rule is used in this file.
#include "../src/audio/core.c"

#define WIRES (88 * SYMPATHETIC)
static float state[2*(BOARDS+WIRES)];

EXPORT float *fixture(void){return state;}
EXPORT int stride(int override){
    if(override>0)exchangeStep=override;
    return exchangeStep;
}
EXPORT int prepareExchange(float liftFraction){
    // All dampers at a fixed fractional opening. No mechanical release kick,
    // no free evolution, no audio input and no readout filters.
    aperture[0]=liftFraction;
    updateHarp(1);
    return connections;
}
EXPORT void exchangeOnly(int iterations){
    for(int j=0;j<BOARDS;j++){
        board[j/4].p[j%4]=state[j];
        board[j/4].q[j%4]=state[BOARDS+WIRES+j];
    }
    for(int j=0;j<WIRES;j++){
        int i=j/SYMPATHETIC,k=j%SYMPATHETIC;
        harp[22*k+i/4].q[i%4]=state[BOARDS+j];
        harp[22*k+i/4].p[i%4]=state[2*BOARDS+WIRES+j];
    }
    for(int j=0;j<iterations;j++)exchange();
    for(int j=0;j<BOARDS;j++){
        state[j]=board[j/4].p[j%4];
        state[BOARDS+WIRES+j]=board[j/4].q[j%4];
    }
    for(int j=0;j<WIRES;j++){
        int i=j/SYMPATHETIC,k=j%SYMPATHETIC;
        state[BOARDS+j]=harp[22*k+i/4].q[i%4];
        state[2*BOARDS+WIRES+j]=harp[22*k+i/4].p[i%4];
    }
}
