// Spatial reconstruction only. This module has separate memory and runs
// outside the synthesizer. Each block holds 16 supported grid points.
#include <wasm_simd128.h>
#define EXPORT __attribute__((visibility("default")))
enum { modes=176, points=106*72, columns=32, pack=16, pair=2 };
static float moment[modes][columns], field[points];

// The JS loader grows memory once for the packed shapes above static data.
typedef float Block[modes][pack];
extern Block __heap_base[];
EXPORT Block *basis(){return __heap_base;}
EXPORT float *moments(){return *moment;}
EXPORT float *surface(){return field;}

EXPORT void project(int n,int clear,int count){
    for(int p=0;p<count;p+=pack){
        float (*shape)[pack]=basis()[p/pack];
        if(n==1){
            // A signed snapshot has only one instant. Vectorize across
            // points instead of processing three empty time samples.
            v128_t u[pack/4]={0};
            for(int m=0;m<modes;m++){
                v128_t q=wasm_f32x4_splat(moment[m][0]);
                #pragma clang loop unroll(full)
                for(int i=0;i<pack/4;i++)
                    u[i]=wasm_f32x4_add(u[i],wasm_f32x4_mul(wasm_v128_load(&shape[m][4*i]),q));
            }
            for(int i=0;i<pack/4;i++)wasm_v128_store(field+p+4*i,u[i]);
            continue;
        }
        // Reuse each set of 16 instants for two adjacent points. Sum all
        // 176 modes before squaring, preserving interference and beating.
        for(int k=0;k<pack;k+=pair){
            v128_t sum[pair]={0};
            for(int t=0;t<n;t+=16){
                v128_t u[pair][4]={0};
                for(int m=0;m<modes;m++){
                    #pragma clang loop unroll(full)
                    for(int j=0;j<pair;j++){
                        v128_t h=wasm_f32x4_splat(shape[m][k+j]);
                        #pragma clang loop unroll(full)
                        for(int i=0;i<4;i++){
                            v128_t q=wasm_v128_load(moment[m]+t+4*i);
                            u[j][i]=wasm_f32x4_add(u[j][i],wasm_f32x4_mul(h,q));
                        }
                    }
                }
                // Keep the original Float32 accumulation order, including
                // the horizontal sum before adding the previous time tile.
                #pragma clang loop unroll(full)
                for(int j=0;j<pair;j++){
                    #pragma clang loop unroll(full)
                    for(int i=0;i<4;i++)
                        sum[j]=wasm_f32x4_add(sum[j],wasm_f32x4_mul(u[j][i],u[j][i]));
                }
            }
            for(int j=0;j<pair;j++)
                field[p+k+j]=wasm_f32x4_extract_lane(sum[j],0)+wasm_f32x4_extract_lane(sum[j],1)
                    +wasm_f32x4_extract_lane(sum[j],2)+wasm_f32x4_extract_lane(sum[j],3)+(clear?0:field[p+k+j]);
        }
    }
}
