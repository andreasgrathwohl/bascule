set(srcs "app_main.c" "recorder.c" "storage.c" "power.c" "ble.c")
if(CONFIG_BSC_SIMULATION)
    list(APPEND srcs "source_sim.c")
else()
    list(APPEND srcs "source_hw.c")
endif()
idf_component_register(SRCS ${srcs} INCLUDE_DIRS "."
    PRIV_REQUIRES bsc_core lsm6dsv80x spi_nand_flash esp_driver_spi esp_driver_gpio
                  esp_driver_uart esp_driver_ledc esp_adc esp_timer esp_partition esp_pm nvs_flash bt
                  esp_app_format app_update esp_system esp_hw_support hal)
target_compile_options(${COMPONENT_LIB} PRIVATE -Wall -Wextra -Werror -Wno-missing-field-initializers)
