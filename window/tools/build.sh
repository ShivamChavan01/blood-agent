#!/bin/bash
# build.sh check|test|build [LINES]: copies window/src to the machine and builds it inside Blood's own tree.
# LANE=1..9 uses a folder and a Blood tree of your own, like up.sh.
export PATH=$PATH:$HOME/.nvm/versions/node/v24.22.1/bin
S=$(cd "$(dirname "$0")/../src" && pwd); n=${2:-40}; T=$(mktemp -d); w=win${LANE:-}; b=bloodsrc${LANE:-}
tar -C "$S" -czf "$T/window-src.tgz" .
instabox cp "$T/window-src.tgz" t3code:$w/window-src.tgz > /dev/null || exit 1
rm -r "$T"
instabox exec --timeout 580 t3code -- bash -lc 'export PATH="$HOME/clang-bin:$HOME/.blood/bin:$HOME/node26/bin:$PATH"; D=~/'$b'/apps/window; rm -rf $D; mkdir -p $D; tar -C $D -xzf ~/'$w'/window-src.tgz
cat > $D/package.blood <<X
/// The window.
Package {
    name: "window"
    src: "."
    entry: "window.main"
    deps: [
        Dep { name: "ui", allow_ffi: true }
        Dep { name: "ui.app", allow_ffi: true }
        Dep { name: "ui.tokens" }
        Dep { name: "md" }
        Dep { name: "syntax" }
        Dep { name: "image" }
        Dep { name: "http", caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "ui.terminal", allow_ffi: true, caps: [.Clock, .Fs, .Net, .Process, .Random, .Scheduler] }
        Dep { name: "vt" }
    ]
    ffi: Ffi { symbols: ["blood_ui_post_event"] }
}
X
 sh ~/trim.sh ~/'$b' '${TRIM:-2000}'
cd ~/'$b'; if [ '$1' = check ]; then blood check --all-errors window.main 2>&1 | tail -'$n'; elif [ '$1' = test ]; then blood test apps/window 2>&1 | tail -'$n'; else blood check --all-errors window.main > ~/'$w'/check.log 2>&1 || { tail -'$n' ~/'$w'/check.log; exit 1; }; rm -f ~/'$w'/window.out; blood build window.main --release -o ~/'$w'/window.out 2>&1 | tail -'$n'; ls -la ~/'$w'/window.out; fi'
