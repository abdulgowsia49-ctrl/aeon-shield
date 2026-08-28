# Project Aeon-Shield — Top-Level CMakeLists.txt
# SPDX-License-Identifier: GPL-2.0-or-later
#
# Build the C/C++ components of the Cyber-Physical Orchestrator.
# Requires: Linux, clang/gcc, libbpf (optional), libxdp (optional),
#           CUDA toolkit (optional), DuckDB C library, OpenSSL, pthreads.

cmake_minimum_required(VERSION 3.18)
project(aeon-shield VERSION 1.0.0 LANGUAGES C CXX)

set(CMAKE_C_STANDARD 17)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_C_STANDARD_REQUIRED ON)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)

# Build type
if(NOT CMAKE_BUILD_TYPE)
    set(CMAKE_BUILD_TYPE Release)
endif()

set(CMAKE_C_FLAGS_RELEASE "-O2 -DNDEBUG")
set(CMAKE_C_FLAGS_DEBUG "-g -O0 -fsanitize=address")

# ================================================================
#  Find Dependencies
# ================================================================

find_package(Threads REQUIRED)
find_package(OpenSSL QUIET)

# Optional: CUDA
include(CheckLanguage)
check_language(CUDA)
if(CMAKE_CUDA_COMPILER)
    enable_language(CUDA)
    set(HAVE_CUDA TRUE)
    message(STATUS "CUDA enabled: ${CMAKE_CUDA_COMPILER}")
else()
    set(HAVE_CUDA FALSE)
    message(STATUS "CUDA not found — skipping CUDA kernels")
endif()

# Optional: libbpf
find_library(LIBBPF bpf)
find_path(LIBBPF_INCLUDE bpf/bpf.h)
if(LIBBPF AND LIBBPF_INCLUDE)
    set(HAVE_BPF TRUE)
    message(STATUS "libbpf found: ${LIBBPF}")
else()
    set(HAVE_BPF FALSE)
    message(STATUS "libbpf not found — skipping BPF programs")
endif()

# Optional: libxdp
find_library(LIBXDP xdp)
if(LIBXDP)
    set(HAVE_XDP TRUE)
    message(STATUS "libxdp found: ${LIBXDP}")
else()
    set(HAVE_XDP FALSE)
    message(STATUS "libxdp not found — AF_XDP driver will not build")
endif()

# Optional: DuckDB
find_library(LIBDUCKDB duckdb)
find_path(DUCKDB_INCLUDE duckdb.h)
if(LIBDUCKDB AND DUCKDB_INCLUDE)
    set(HAVE_DUCKDB TRUE)
    message(STATUS "DuckDB found: ${LIBDUCKDB}")
else()
    set(HAVE_DUCKDB FALSE)
    message(STATUS "DuckDB not found — persistence sink will not build")
endif()

# ================================================================
#  Common Library
# ================================================================

add_library(aeon_common STATIC
    src/common/crc32c.c
)
target_include_directories(aeon_common PUBLIC src/common)
target_compile_options(aeon_common PRIVATE -msse4.2)

# Ring buffer + memfd (Linux-only)
if(UNIX)
    target_sources(aeon_common PRIVATE
        src/common/ring_buffer.c
        src/common/memfd_bus.c
    )
endif()

# ================================================================
#  HAL Library
# ================================================================

add_library(aeon_hal STATIC
    src/hal/thermal_state_machine.c
    src/hal/rapl_clamp.c
    src/hal/gpu_power_queue.c
    src/hal/power_governor.c
)
target_include_directories(aeon_hal PUBLIC src/hal src/common)
target_link_libraries(aeon_hal PRIVATE
    aeon_common
    Threads::Threads
    m
)

# ================================================================
#  CUDA Kernel (optional)
# ================================================================

if(HAVE_CUDA)
    add_library(aeon_cuda STATIC
        src/hal/cuda/synthetic_noise_kernel.cu
    )
    set_target_properties(aeon_cuda PROPERTIES
        CUDA_SEPARABLE_COMPILATION ON
        CUDA_ARCHITECTURES "75;80;86;89;90"
    )
    target_link_libraries(aeon_hal PRIVATE aeon_cuda)
endif()

# ================================================================
#  Driver Library (Linux-only, requires libxdp + libbpf)
# ================================================================

if(UNIX AND HAVE_XDP AND HAVE_BPF AND OPENSSL_FOUND)
    add_library(aeon_driver STATIC
        src/driver/af_xdp_ingress.c
        src/driver/iec61850_sv_parser.c
        src/driver/af_packet_fallback.c
    )
    target_include_directories(aeon_driver PUBLIC
        src/driver
        ${LIBBPF_INCLUDE}
    )
    target_link_libraries(aeon_driver PRIVATE
        ${LIBXDP}
        ${LIBBPF}
        OpenSSL::Crypto
        aeon_common
        m
    )

    # BPF CO-RE program (compiled separately with clang)
    add_custom_command(
        OUTPUT ${CMAKE_BINARY_DIR}/bpf_sv_filter.bpf.o
        COMMAND clang -O2 -g -target bpf
                -I${LIBBPF_INCLUDE}
                -c ${CMAKE_SOURCE_DIR}/src/driver/bpf_sv_filter.bpf.c
                -o ${CMAKE_BINARY_DIR}/bpf_sv_filter.bpf.o
        DEPENDS src/driver/bpf_sv_filter.bpf.c
        COMMENT "Compiling BPF CO-RE program"
    )
    add_custom_target(bpf_sv_filter ALL
        DEPENDS ${CMAKE_BINARY_DIR}/bpf_sv_filter.bpf.o
    )
endif()

# ================================================================
#  Persistence Library (requires DuckDB)
# ================================================================

if(HAVE_DUCKDB)
    add_library(aeon_persistence STATIC
        src/persistence/duckdb_sink.cpp
    )
    target_include_directories(aeon_persistence PUBLIC
        src/persistence
        ${DUCKDB_INCLUDE}
    )
    target_link_libraries(aeon_persistence PRIVATE
        ${LIBDUCKDB}
        Threads::Threads
    )
endif()

# ================================================================
#  Slurm SPANK Plugin (shared library)
# ================================================================

find_path(SLURM_INCLUDE slurm/spank.h)
if(SLURM_INCLUDE)
    add_library(spank_aeonshield SHARED
        src/slurm/spank_aeonshield.c
    )
    target_include_directories(spank_aeonshield PRIVATE ${SLURM_INCLUDE})
    target_link_libraries(spank_aeonshield PRIVATE m)
    message(STATUS "Slurm SPANK plugin enabled")
endif()

# ================================================================
#  Main Daemon Executable
# ================================================================

add_executable(aeond src/hal/power_governor.c)
target_link_libraries(aeond PRIVATE aeon_hal aeon_common Threads::Threads m)

if(HAVE_DUCKDB)
    target_link_libraries(aeond PRIVATE aeon_persistence)
endif()

# ================================================================
#  Install
# ================================================================

install(TARGETS aeond DESTINATION bin)
install(FILES ${CMAKE_BINARY_DIR}/bpf_sv_filter.bpf.o
        DESTINATION share/aeon-shield/bpf OPTIONAL)
