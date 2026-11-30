# Minimal PE reader: VA <-> file offset, for reading static tables/strings from DRACULA.EXE.
import struct, sys
class PE:
    def __init__(s, path):
        d = s.d = open(path, 'rb').read()
        pe = struct.unpack_from('<I', d, 0x3c)[0]
        n = struct.unpack_from('<H', d, pe + 6)[0]; opt = struct.unpack_from('<H', d, pe + 20)[0]
        s.base = struct.unpack_from('<I', d, pe + 24 + 28)[0]
        s.secs = []
        for i in range(n):
            o = pe + 24 + opt + i * 40
            name = d[o:o+8].rstrip(b'\0').decode(); vs, va, rs, ro = struct.unpack_from('<IIII', d, o + 8)
            s.secs.append((name, s.base + va, vs, ro, rs))
    def off(s, va):
        for name, v, vs, ro, rs in s.secs:
            if v <= va < v + max(vs, rs): return ro + va - v if va - v < rs else None
    def u32(s, va): o = s.off(va); return None if o is None else struct.unpack_from('<I', s.d, o)[0]
    def i32(s, va): o = s.off(va); return None if o is None else struct.unpack_from('<i', s.d, o)[0]
    def cstr(s, va): o = s.off(va); e = s.d.index(b'\0', o); return s.d[o:e].decode('latin1')
if __name__ == '__main__':
    p = PE(sys.argv[1]); print(hex(p.base)); [print(x[0], hex(x[1]), hex(x[2]), hex(x[3]), hex(x[4])) for x in p.secs]
