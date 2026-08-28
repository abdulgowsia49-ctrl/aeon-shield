/*
 * Project Aeon-Shield — CUDA Synthetic Matrix Noise Kernel
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Synthetic FP32 matrix multiply with noise injection for GPU thermal
 * stress testing and die-level temperature gradient validation.
 *
 * Compile: nvcc -O2 -arch=sm_75 synthetic_noise_kernel.cu -o synthetic_noise
 */

#include <cuda_runtime.h>
#include <curand_kernel.h>
#include <stdio.h>
#include <stdlib.h>
#include <math.h>

/* ================================================================
 *  Configuration
 * ================================================================ */

#define MATRIX_DIM         1024
#define TILE_SIZE          16
#define NOISE_AMPLITUDE    0.01f
#define STRESS_ITERATIONS  100
#define BLOCK_DIM          TILE_SIZE

/* ================================================================
 *  Noise-Injected Matrix Multiply Kernel (Tiled, Shared Memory)
 * ================================================================ */

__global__ void synthetic_noise_matmul(
    const float * __restrict__ A,
    const float * __restrict__ B,
    float       * __restrict__ C,
    int N,
    unsigned long long seed,
    float noise_amplitude)
{
    __shared__ float tileA[TILE_SIZE][TILE_SIZE];
    __shared__ float tileB[TILE_SIZE][TILE_SIZE];

    int row = blockIdx.y * TILE_SIZE + threadIdx.y;
    int col = blockIdx.x * TILE_SIZE + threadIdx.x;

    /* Initialize per-thread PRNG for noise injection */
    curandState rng;
    curand_init(seed, (unsigned long long)(row * N + col), 0, &rng);

    float acc = 0.0f;

    int num_tiles = (N + TILE_SIZE - 1) / TILE_SIZE;

    for (int t = 0; t < num_tiles; t++) {
        /* Load tiles into shared memory with bounds checking */
        int aCol = t * TILE_SIZE + threadIdx.x;
        int bRow = t * TILE_SIZE + threadIdx.y;

        tileA[threadIdx.y][threadIdx.x] =
            (row < N && aCol < N) ? A[row * N + aCol] : 0.0f;
        tileB[threadIdx.y][threadIdx.x] =
            (bRow < N && col < N) ? B[bRow * N + col] : 0.0f;

        __syncthreads();

        /* Multiply tile elements with noise injection */
        #pragma unroll
        for (int k = 0; k < TILE_SIZE; k++) {
            float noise = curand_normal(&rng) * noise_amplitude;
            acc += tileA[threadIdx.y][k] * tileB[k][threadIdx.x] + noise;
        }

        __syncthreads();
    }

    /* Write result */
    if (row < N && col < N)
        C[row * N + col] = acc;
}

/* ================================================================
 *  Per-Die Temperature Pulse Kernel
 *
 *  Generates synthetic thermal load on specific SM clusters to
 *  simulate per-die temperature differentials for the Digital Twin.
 * ================================================================ */

__global__ void thermal_pulse_kernel(
    float *scratch,
    int iterations,
    float intensity,
    unsigned long long seed)
{
    int tid = blockIdx.x * blockDim.x + threadIdx.x;
    curandState rng;
    curand_init(seed, (unsigned long long)tid, 0, &rng);

    float val = 1.0f;
    for (int i = 0; i < iterations; i++) {
        /* Heavy FMA chain to maximize thermal dissipation */
        val = fmaf(val, 1.00001f, curand_normal(&rng) * 0.001f);
        val = fmaf(val, intensity, -val * 0.5f);
        val = sqrtf(fabsf(val)) + 1.0f;
    }

    /* Prevent dead-code elimination */
    if (tid == 0)
        scratch[0] = val;
}

/* ================================================================
 *  Telemetry Readback Kernel
 *
 *  Computes per-block statistics (mean, variance) from the result
 *  matrix to feed into the Digital Twin thermal model.
 * ================================================================ */

__global__ void telemetry_reduce(
    const float *C,
    float       *block_means,
    float       *block_vars,
    int N)
{
    __shared__ float sdata[256];

    int bid = blockIdx.x;
    int tid = threadIdx.x;
    int block_elements = (N * N + gridDim.x - 1) / gridDim.x;
    int start = bid * block_elements;

    /* Compute mean */
    float sum = 0.0f;
    for (int i = tid; i < block_elements && (start + i) < N * N; i += blockDim.x)
        sum += C[start + i];

    sdata[tid] = sum;
    __syncthreads();

    for (int s = blockDim.x / 2; s > 0; s >>= 1) {
        if (tid < s)
            sdata[tid] += sdata[tid + s];
        __syncthreads();
    }

    float mean = sdata[0] / (float)block_elements;

    /* Compute variance */
    float var_sum = 0.0f;
    for (int i = tid; i < block_elements && (start + i) < N * N; i += blockDim.x) {
        float diff = C[start + i] - mean;
        var_sum += diff * diff;
    }

    sdata[tid] = var_sum;
    __syncthreads();

    for (int s = blockDim.x / 2; s > 0; s >>= 1) {
        if (tid < s)
            sdata[tid] += sdata[tid + s];
        __syncthreads();
    }

    if (tid == 0) {
        block_means[bid] = mean;
        block_vars[bid]  = sdata[0] / (float)block_elements;
    }
}

/* ================================================================
 *  Host-Side Orchestrator
 * ================================================================ */

typedef struct {
    float *d_A, *d_B, *d_C;
    float *d_scratch;
    float *d_block_means, *d_block_vars;
    float *h_block_means, *h_block_vars;
    int    N;
    int    num_telemetry_blocks;
    cudaStream_t compute_stream;
    cudaStream_t telemetry_stream;
} noise_kernel_ctx_t;

extern "C" int noise_kernel_init(noise_kernel_ctx_t *ctx, int matrix_dim)
{
    ctx->N = matrix_dim;
    ctx->num_telemetry_blocks = 8;  /* One per simulated accelerator die */

    size_t mat_bytes = (size_t)matrix_dim * matrix_dim * sizeof(float);

    cudaMalloc(&ctx->d_A, mat_bytes);
    cudaMalloc(&ctx->d_B, mat_bytes);
    cudaMalloc(&ctx->d_C, mat_bytes);
    cudaMalloc(&ctx->d_scratch, 256 * sizeof(float));
    cudaMalloc(&ctx->d_block_means, ctx->num_telemetry_blocks * sizeof(float));
    cudaMalloc(&ctx->d_block_vars,  ctx->num_telemetry_blocks * sizeof(float));

    ctx->h_block_means = (float *)malloc(ctx->num_telemetry_blocks * sizeof(float));
    ctx->h_block_vars  = (float *)malloc(ctx->num_telemetry_blocks * sizeof(float));

    /* Initialize matrices with deterministic values */
    float *h_A = (float *)malloc(mat_bytes);
    float *h_B = (float *)malloc(mat_bytes);
    for (int i = 0; i < matrix_dim * matrix_dim; i++) {
        h_A[i] = sinf((float)i * 0.001f);
        h_B[i] = cosf((float)i * 0.001f);
    }
    cudaMemcpy(ctx->d_A, h_A, mat_bytes, cudaMemcpyHostToDevice);
    cudaMemcpy(ctx->d_B, h_B, mat_bytes, cudaMemcpyHostToDevice);
    free(h_A);
    free(h_B);

    cudaStreamCreate(&ctx->compute_stream);
    cudaStreamCreate(&ctx->telemetry_stream);

    return 0;
}

extern "C" int noise_kernel_run_iteration(noise_kernel_ctx_t *ctx,
                                          float noise_amp,
                                          unsigned long long seed)
{
    int N = ctx->N;
    dim3 block(TILE_SIZE, TILE_SIZE);
    dim3 grid((N + TILE_SIZE - 1) / TILE_SIZE, (N + TILE_SIZE - 1) / TILE_SIZE);

    /* Launch noise-injected matmul on compute stream */
    synthetic_noise_matmul<<<grid, block, 0, ctx->compute_stream>>>(
        ctx->d_A, ctx->d_B, ctx->d_C, N, seed, noise_amp);

    /* Launch thermal pulse on compute stream */
    thermal_pulse_kernel<<<8, 256, 0, ctx->compute_stream>>>(
        ctx->d_scratch, STRESS_ITERATIONS, noise_amp * 10.0f, seed + 42);

    /* Concurrently launch telemetry reduction on telemetry stream */
    telemetry_reduce<<<ctx->num_telemetry_blocks, 256, 0, ctx->telemetry_stream>>>(
        ctx->d_C, ctx->d_block_means, ctx->d_block_vars, N);

    /* Async copy telemetry back to host */
    cudaMemcpyAsync(ctx->h_block_means, ctx->d_block_means,
                    ctx->num_telemetry_blocks * sizeof(float),
                    cudaMemcpyDeviceToHost, ctx->telemetry_stream);
    cudaMemcpyAsync(ctx->h_block_vars, ctx->d_block_vars,
                    ctx->num_telemetry_blocks * sizeof(float),
                    cudaMemcpyDeviceToHost, ctx->telemetry_stream);

    return 0;
}

extern "C" int noise_kernel_sync_telemetry(noise_kernel_ctx_t *ctx,
                                           float *means, float *vars,
                                           int max_blocks)
{
    cudaStreamSynchronize(ctx->telemetry_stream);

    int n = (max_blocks < ctx->num_telemetry_blocks) ? max_blocks
                                                     : ctx->num_telemetry_blocks;
    memcpy(means, ctx->h_block_means, n * sizeof(float));
    memcpy(vars,  ctx->h_block_vars,  n * sizeof(float));
    return n;
}

extern "C" void noise_kernel_destroy(noise_kernel_ctx_t *ctx)
{
    cudaFree(ctx->d_A);
    cudaFree(ctx->d_B);
    cudaFree(ctx->d_C);
    cudaFree(ctx->d_scratch);
    cudaFree(ctx->d_block_means);
    cudaFree(ctx->d_block_vars);
    free(ctx->h_block_means);
    free(ctx->h_block_vars);
    cudaStreamDestroy(ctx->compute_stream);
    cudaStreamDestroy(ctx->telemetry_stream);
}
