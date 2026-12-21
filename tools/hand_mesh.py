"""Generate Luke's grip meshes in millimetres. Requires numpy and scikit-image."""
from pathlib import Path
import numpy as np
from skimage.measure import marching_cubes
out=Path(__file__).resolve().parents[1]/'godot/hands'
out.mkdir(exist_ok=True)
step=2.
def start(low,high):
 global origin,field
 origin=np.array(low)
 field=np.full(np.ceil((np.array(high)-origin)/step).astype(int),1000,dtype=np.float32)
def section(a,b,r,s,blend=5,scale=(1,1,1)):
 a,b,r,s,scale=map(np.asarray,(a,b,r,s,scale))
 margin=(max(r,s)+blend+5)*scale
 lo=np.maximum(0,np.floor((np.minimum(a,b)-margin-origin)/step).astype(int))
 hi=np.minimum(field.shape,np.ceil((np.maximum(a,b)+margin-origin)/step).astype(int))
 sl=tuple(slice(x,y) for x,y in zip(lo,hi))
 dst=field[sl]
 coords=np.ogrid[sl]
 p=[(v*step+origin[i]-a[i])/scale[i] for i,v in enumerate(coords)]
 d=(b-a)/scale
 t=np.clip(sum(x*y for x,y in zip(p,d))/max(1e-8,d@d),0,1)
 dist=sum((x-t*y)**2 for x,y in zip(p,d))**.5-r-t*(s-r)
 h=np.maximum(blend-np.abs(dst-dist),0)/blend
 dst[:]=np.minimum(dst,dist)-h*h*blend*.25
def chain(pts,blend=5,scale=(1,1,1)):
 for a,b in zip(pts,pts[1:]):section(a[:3],b[:3],a[3],b[3],blend,scale)
def save(name):
 v,f,n,_=marching_cubes(field,0,spacing=(step,)*3,allow_degenerate=False)
 v=(v+origin)*.001
 n=-n
 if np.dot(np.cross(v[f[0,1]]-v[f[0,0]],v[f[0,2]]-v[f[0,0]]),n[f[0,0]])<0:f=f[:,::-1]
 with (out/(name+'.obj')).open('w') as fp:
  np.savetxt(fp,v,'v %.6f %.6f %.6f')
  np.savetxt(fp,n,'vn %.5f %.5f %.5f')
  np.savetxt(fp,np.repeat(f+1,2,axis=1),'f %d//%d %d//%d %d//%d')
 print(name,len(v))
# Left hand around the wheel, mirrored on the right.
start((-145,-213,-95),(95,93,305))
chain([(-67,-130,228,49),(-47,-88,170,45),(-25,-40,95,34),(-19,-24,67,29)],9,(1,.79,1))
chain([(-19,-22,65,27),(-12,-7,42,38),(-13,2,29,36)],8,(.78,1.1,.44))
for i,y in enumerate([34,11,-11,-32]):
 z=[0,-4,0,6][i]
 chain([(-12,y*.65,43,12),(-34,y,31+z,11.5),(-36,y,2+z,10),(-23,y,-22+z,9.5),(-1,y-2,-30+z,8.6),(10,y-4,-23+z,8)],3.5)
 chain([(-35,y,33+z,8),(-25,y*.68,45,5),(-19,y*.39-8,63,3.8)],4)
chain([(1,-9,36,19),(16,6,26,15),(24,25,17,12),(24,41,5,10),(19,49,-6,9)],6)
save('wheel')
for heavy in [False,True]:
 start((-270,-268,-192),(160,120,400))
 q=46 if heavy else 0
 chain([(-179,-153-q,325,51),(-140,-126-q,237,46),(-83,-94-q,124,35),(-54,-78-q,76,29)],9,(1,.77,1))
 chain([(-53,-78-q,72,27),(-34,-73-q,29,39),(-14,-72-q,-12,40)],10,(1,.47,1.2))
 for i,z in enumerate([-48,-25,-2,20]):
  chain([(-27,-72-q,z+18,13),(14,-70-q,z,11),(42,-60-q,z,10),(53,-41-q,z,9),(53,-23-q+i*4,z,8)],4)
  chain([(-29,-84-q,z+13,5),(-60,-93-q,89,3)],6)
 chain([(-51,-74-q,44,21),(-62-q*.95,-45-q*.7,15,19),(-65-q,-16-q*.3,-9,14),(-59-q,7,-24,11),(-53-q,21,-40,10)],7)
 save('launcher' if heavy else 'rifle')
