.DEFAULT_GOAL := all
include $(PSL1GHT)/ppu_rules
TITLE := TeejFox
APPID := TFOX00001
CONTENTID := UP0001-$(APPID)_00-0000000000000000
BUILDDIR := $(CURDIR)/build
ICON0 := $(CURDIR)/assets/ICON0.PNG
PKGFILES := $(CURDIR)/assets
.PHONY: all
all: TeejFox.pkg
TeejFox.elf: source/main.c source/live.h include/pl_mpeg.h include/font8x8_basic.h
	ppu-gcc -std=gnu11 -O3 -mcpu=cell $(MACHDEP) -Iinclude $(LIBPSL1GHT_INC) $< $(LIBPSL1GHT_LIB) -lrsx -lgcm_sys -lsysutil -lio -laudio -lnet -lsysmodule -lm -lrt -llv2 -o $@


