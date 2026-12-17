// Spatial reconstruction only. This module has separate memory and runs
// outside the synthesizer. Tile across time so each 5 MB bank of shapes
// can serve up to 32 instants in a single pass through memory.
#include <wasm_simd128.h>
#define EXPORT __attribute__((visibility("default")))
enum { modes=176, points=106*72, columns=32 };
static float shape[points][modes], moment[modes][columns], field[points];
EXPORT float *basis(){return *shape;}
EXPORT float *moments(){return *moment;}
EXPORT float *surface(){return field;}

// Column 0 alone gives a signed snapshot. Otherwise accumulate sum of
// squares AFTER summing all the modal coordinates (including interference).
EXPORT void project(int n,int clear){
    if(n==1){
        for(int p=0;p<points;p++){
            v128_t a=wasm_f32x4_splat(0);
            for(int m=0;m<modes;m++){
                a=wasm_f32x4_add(a,wasm_f32x4_mul(wasm_v128_load(&moment[m][0]),wasm_f32x4_splat(shape[p][m])));
            }
            field[p]=wasm_f32x4_extract_lane(a,0);
        }
        return;
    }
    for(int p=0;p<points;p++){
        v128_t sum=wasm_f32x4_splat(0);
        for(int t=0;t<n;t+=16){
            v128_t a=wasm_f32x4_splat(0),b=a,c=a,d=a;
            for(int m=0;m<modes;m++){
                v128_t h=wasm_f32x4_splat(shape[p][m]);
                float *q=&moment[m][t];
                a=wasm_f32x4_add(a,wasm_f32x4_mul(h,wasm_v128_load(q)));
                b=wasm_f32x4_add(b,wasm_f32x4_mul(h,wasm_v128_load(q+4)));
                c=wasm_f32x4_add(c,wasm_f32x4_mul(h,wasm_v128_load(q+8)));
                d=wasm_f32x4_add(d,wasm_f32x4_mul(h,wasm_v128_load(q+12)));
            }
            v128_t ab=wasm_f32x4_add(wasm_f32x4_mul(a,a),wasm_f32x4_mul(b,b));
            v128_t cd=wasm_f32x4_add(wasm_f32x4_mul(c,c),wasm_f32x4_mul(d,d));
            sum=wasm_f32x4_add(sum,wasm_f32x4_add(ab,cd));
        }
        field[p]=(clear?0:field[p])+wasm_f32x4_extract_lane(sum,0)+wasm_f32x4_extract_lane(sum,1)
            +wasm_f32x4_extract_lane(sum,2)+wasm_f32x4_extract_lane(sum,3);
    }
}
