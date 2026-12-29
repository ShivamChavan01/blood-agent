#!/bin/sh
# Run from core/ on the build machine: sh tools/build-portable.sh
# Builds core-portable.out, linked against Ubuntu 24.04's C library so it runs there and on anything newer.
# The code is compiled as usual. Only linking uses the older library.
set -eu
root=$HOME/root2404
if [ ! -e "$root/ready" ]; then
  rm -rf "$root"
  mkdir -p "$root/deb"
  site=http://archive.ubuntu.com/ubuntu
  for part in noble-updates noble; do curl -fsS "$site/dists/$part/main/binary-amd64/Packages.gz" | gunzip; done > "$root/deb/list"
  for name in libc6 libc6-dev libgcc-13-dev libgcc-s1; do
    entry=$(awk -v n="$name" '/^Package: /{ok=($2==n)} ok&&/^Filename: /{f=$2} ok&&/^SHA256: /{print f, $2; exit}' "$root/deb/list")
    curl -fsS -o "$root/deb/$name.deb" "$site/${entry% *}"
    echo "${entry#* }  $root/deb/$name.deb" | sha256sum -c -
    dpkg-deb -x "$root/deb/$name.deb" "$root"
  done
  rm -r "$root/deb"
  # The packages leave these links out, but the library's own files point through them.
  [ -e "$root/lib" ] || ln -s usr/lib "$root/lib"
  [ -e "$root/lib64" ] || ln -s usr/lib64 "$root/lib64"
  touch "$root/ready"
fi
bin=$HOME/clang-2404
mkdir -p "$bin"
cat > "$bin/clang" <<WRAP
#!/bin/sh
for a in "\$@"; do
  case \$a in -c|-S|-E|-fsyntax-only|-M|-MM|--version|-print-*|-dump*) exec /usr/bin/clang-21 "\$@" ;; esac
done
exec /usr/bin/clang-21 "\$@" --sysroot=$root --gcc-install-dir=$root/usr/lib/gcc/x86_64-linux-gnu/13
WRAP
chmod +x "$bin/clang"
BLOOD_CC="$bin/clang" PATH="$bin:$PATH" blood build app -o core-portable.out --release
echo "needs $(objdump -T core-portable.out | grep -o 'GLIBC_2\.[0-9]*' | sort -uV | tail -1)"
