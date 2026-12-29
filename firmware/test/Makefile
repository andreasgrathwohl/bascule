CORE := ../components/bsc_core
CFLAGS := -std=gnu11 -g -O1 -Wall -Wextra -Werror -fsanitize=address,undefined -I$(CORE)/include
run: test_core
	./test_core
test_core: test_core.c $(wildcard $(CORE)/*.c) $(wildcard $(CORE)/include/*.h)
	$(CC) $(CFLAGS) test_core.c $(CORE)/*.c -lm -o $@
clean:
	rm -f test_core
.PHONY: run clean
