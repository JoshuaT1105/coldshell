#!/bin/bash
# Build the original AFGL LOWTRAN7 (rev 4.2) and validate it against the AFGL reference output.
# usage: build_lowtran7.sh WORKDIR        (needs curl, unzip, gfortran, python3)
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); W=$1; mkdir -p "$W/src" "$W/ref"
[ -d "$W/src/lowtran-main" ] || { curl -fsSL -o "$W/lowtran.zip" https://codeload.github.com/space-physics/lowtran/zip/refs/heads/main
  unzip -q "$W/lowtran.zip" -d "$W/src"; }
A="$W/src/lowtran-main/archive"            # archive/TAPE1 = original 1992 source tape file
cat > "$W/ranf_stub.f" <<'F'
C     CDC random generator: used only by the NOAA cirrus option (ICLD=20),
C     never used here.  Stop loudly if it is reached.
      REAL FUNCTION RANF(X)
      REAL X
      STOP 'RANF STUB REACHED'
      END
      SUBROUTINE RANSET(X)
      REAL X
      STOP 'RANSET STUB REACHED'
      END
F
FL="-std=legacy -O1 -fno-automatic -finit-local-zero -w"
gfortran $FL -o "$W/lt7orig" "$A/TAPE1" -x f77 "$W/ranf_stub.f" 2>/dev/null || {
  cp "$A/TAPE1" "$W/lt7orig.f"; gfortran $FL -o "$W/lt7orig" "$W/lt7orig.f" "$W/ranf_stub.f"; }
# second executable: identical physics, TAPE7 printed with more digits
cp "$A/TAPE1" "$W/lt7.f"
sed -i -e 's/^  917 FORMAT(F7.0,F8.4,1PE9.2,T96,E10.3) */  917 FORMAT(F7.0,F10.7,1P2E14.6)/' \
       -e 's/^  907 FORMAT(F7.0,11F8.4,1PE10.3) */  907 FORMAT(F7.0,11F10.7,1PE13.5)/' "$W/lt7.f"
[ "$(diff "$A/TAPE1" "$W/lt7.f" | grep -c '^>')" = 2 ]
gfortran $FL -o "$W/lt7" "$W/lt7.f" "$W/ranf_stub.f"
cut -c1-80 "$A/lowtran7.3" > "$W/ref/TAPE5"
(cd "$W/ref" && ../lt7orig 2>/dev/null)
python3 -I "$HERE/compare_reference.py" "$W/ref/TAPE6" "$A/TAPE4_MasterTape6Reference.txt"
