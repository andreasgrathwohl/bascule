idf_component_register(SRCS "format.c" "store.c" "imu_stream.c" "ubx.c" "charge.c" "ride_state.c" INCLUDE_DIRS "include")
target_compile_options(${COMPONENT_LIB} PRIVATE -Wall -Wextra -Werror)
