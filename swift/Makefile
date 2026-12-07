# Build and test VaultKit.
#
# Two macOS-specific workarounds are baked in here rather than left as things
# you have to know. Both are no-ops on CI, where the checkout is not in iCloud
# and a full Xcode is installed.
#
# 1. SCRATCH lives outside the repo. This checkout sits under ~/Desktop, which
#    iCloud Drive syncs, and iCloud writes com.apple.FinderInfo onto files as it
#    syncs them. codesign refuses to sign a bundle carrying that xattr
#    ("resource fork, Finder information, or similar detritus not allowed"), so
#    an in-tree .build fails at the signing step. Stripping with `xattr -cr`
#    only works until the next sync.
#
# 2. PLUGIN_FLAGS points the compiler at the swift-testing macro plugin. With
#    only Command Line Tools installed, libTestingMacros.dylib sits in a
#    `plugins/testing/` subdirectory that the frontend does not scan, so the
#    @Test macro fails to resolve on a clean build. A full Xcode puts it where
#    the compiler already looks, and the flag is then unnecessary -- so it is
#    added only when that directory actually exists.

SCRATCH     := /tmp/vaultkit-build
DEVELOPER   := $(shell xcode-select -p 2>/dev/null)
TESTING_DIR := $(DEVELOPER)/usr/lib/swift/host/plugins/testing
PLUGIN_FLAGS = $(if $(wildcard $(TESTING_DIR)),-Xswiftc -plugin-path -Xswiftc $(TESTING_DIR),)

.DEFAULT_GOAL := help
.PHONY: help build test clean doctor

help:  ## Show available targets
	@grep -hE '^[a-z-]+:.*## ' $(MAKEFILE_LIST) | sed 's/:.*## /|/' | awk -F'|' '{printf "  %-10s %s\n", $$1, $$2}'

build:  ## Build the library
	swift build --scratch-path $(SCRATCH) $(PLUGIN_FLAGS)

test:  ## Run the test suite
	swift test --scratch-path $(SCRATCH) $(PLUGIN_FLAGS)

clean:  ## Remove build products
	rm -rf $(SCRATCH) .build

doctor:  ## Report what the local toolchain can and cannot build
	@echo "developer dir : $(DEVELOPER)"
	@swift --version 2>/dev/null | head -1
	@printf 'testing macros: '; [ -d "$(TESTING_DIR)" ] && echo "$(TESTING_DIR)" || echo "not found"
	@printf 'iOS SDK       : '; xcrun --sdk iphonesimulator --show-sdk-version 2>/dev/null || echo "absent (needs full Xcode)"
	@printf 'SwiftUI macros: '; \
	  if [ -f "$(DEVELOPER)/usr/lib/swift/host/plugins/libSwiftUIMacros.dylib" ]; then echo present; \
	  else echo "absent (needs full Xcode -- the app target cannot build here)"; fi
