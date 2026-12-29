CORE := ../components/bsc_core
DHARA := ../components/dhara/dhara/dhara
CFLAGS := -std=gnu11 -g -O1 -Wall -Wextra -Werror -fsanitize=address,undefined
run: test_core test_dhara
	./test_core
	./test_dhara
test_core: test_core.c $(wildcard $(CORE)/*.c) $(wildcard $(CORE)/include/*.h)
	$(CC) $(CFLAGS) -I$(CORE)/include test_core.c $(CORE)/*.c -lm -o $@
# Fremdcode: seine eigenen Warnungen sind nicht unsere.
test_dhara: test_dhara.c $(wildcard $(DHARA)/*.[ch])
	$(CC) $(CFLAGS) -Wno-sign-compare -Wno-unused-parameter -Idhara_stub -I$(DHARA) test_dhara.c $(DHARA)/*.c -o $@
clean:
	rm -f test_core test_dhara
.PHONY: run clean
