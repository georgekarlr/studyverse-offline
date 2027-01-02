"""Shared offline GLB writer and stride clips for the two Breakwater projects."""
import json
import math as m
import struct

import numpy as np
from harbor_materials import timber

tau = 2*m.pi

class Model:
    def __init__(self):
        self.d = dict(asset={'version':'2.0'}, scene=0, scenes=[{'nodes':[0]}],
                      nodes=[{'name':'Set','children':[]}], meshes=[], accessors=[],
                      bufferViews=[], materials=[{'name':'Harbor','pbrMetallicRoughness':
                      {'metallicFactor':0,'roughnessFactor':1}}])
        self.buf=bytearray()
        self.parts={}
        self.images={}
        self.maps={}
        self.surfaces={}
        self.joint=0
        self.bones=[]

    def part(self,name):
        self.name=name
        self.v,self.col,self.tri,self.joints=self.parts.setdefault(name,([],[],[],[]))

    def face(self,color,*points):
        # Bake sunlight per face for the faceted art style.
        a,b,c=map(np.array,points[:3])
        n=np.cross(b-a,c-a)
        light=.76+.23*np.dot(n,[-.36,.85,.38])/max(.00001,np.linalg.norm(n))
        rgb=[min(255,round(int(color[i:i+2],16)*light)) for i in (0,2,4)]+[255]
        k=len(self.v)
        self.v.extend(points)
        self.col.extend([rgb]*len(points))
        self.joints.extend([[self.joint,0,0,0]]*len(points))
        for j in range(2,len(points)):
            self.tri.extend((k,k+j-1,k+j))

    def block(self,x,y,z,w,h,d,color):
        p=[(x+i*w*.5,y+j*h*.5,z+k*d*.5) for k in (-1,1) for j in (-1,1) for i in (-1,1)]
        for ids in [(0,2,3,1),(4,5,7,6),(0,4,6,2),(1,3,7,5),(2,6,7,3),(0,1,5,4)]:
            self.face(color,*(p[i] for i in ids))

    def drum(self,x,y,z,r,h,color,n=10,top=None):
        def ring(y,r):
            return [(x+m.cos(i*tau/n)*r,y,z+m.sin(i*tau/n)*r) for i in range(n)]
        a,b=ring(y-h/2,r),ring(y+h/2,r if top is None else top)
        self.face(color,*a)
        self.face(color,*reversed(b))
        for i in range(n):
            self.face(color,a[i-1],b[i-1],b[i],a[i])

    def surface(self,name,texture,uv,alpha=1):
        self.part(name)
        self.surfaces[name]=(texture,uv,alpha)

    def material(self,name,attrs,points):
        if name not in self.surfaces:
            return 0
        texture,uv,alpha=self.surfaces[name]
        attrs['TEXCOORD_0']=self.acc([uv(*p) for p in points],'VEC2')
        # Every course deck samples one shared native texture at runtime.
        if texture is timber():
            if texture not in self.maps:
                self.maps[texture]=len(self.d['materials'])
                self.d['materials'].append(dict(name='Course'))
            return self.maps[texture]
        if (texture,alpha) in self.maps:
            return self.maps[texture,alpha]
        d=self.d
        if texture not in self.images:
            self.buf.extend(bytes(-len(self.buf)%4))
            view=len(d['bufferViews'])
            d['bufferViews'].append(dict(buffer=0,byteOffset=len(self.buf),byteLength=len(texture)))
            self.buf.extend(texture)
            index=len(d.setdefault('images',[]))
            d['images'].append(dict(mimeType='image/jpeg',bufferView=view))
            d.setdefault('textures',[]).append(dict(source=index))
            self.images[texture]=index
        index=self.images[texture]
        mat=len(d['materials'])
        d['materials'].append(dict(name=name,alphaMode='BLEND' if alpha<1 else 'OPAQUE',
            pbrMetallicRoughness=dict(baseColorTexture=dict(index=index),
                                     baseColorFactor=[1,1,1,alpha],metallicFactor=0,roughnessFactor=1)))
        self.maps[texture,alpha]=mat
        return mat

    def loft(self,x,z,profile,color,n=12):
        # Each profile row is height, half-width, half-depth and fore/aft offset.
        prev=None
        for y,rx,rz,dz in profile:
            ring=[(x+rx*m.cos(i*tau/n),y,z+dz+rz*m.sin(i*tau/n)) for i in range(n)]
            if prev is None:
                self.face(color,*ring)
            else:
                for i in range(n):
                    self.face(color,prev[i-1],ring[i-1],ring[i],prev[i])
            prev=ring
        self.face(color,*reversed(prev))

    def pad(self,left,right,y,z,r,color):
        def ring(x):
            return [(x,y+r*m.cos(i*tau/16),z+r*m.sin(i*tau/16)) for i in range(16)]
        a,b=ring(left),ring(right)
        self.face(color,*reversed(a))
        self.face(color,*b)
        for i in range(16):
            self.face(color,a[i-1],a[i],b[i],b[i-1])

    def shade(self,x,y,z,w,d,alpha,blur):
        # Contact patch with feathered edges and an opaque interior.
        def corners(b):
            return [(x+i*(w*.5+b),y,z+j*(d*.5+b)) for i,j in
                    [(-1,-1),(-1,1),(1,1),(1,-1)]]
        def patch(points,opacity):
            self.face('061b26',*points)
            self.col[-4:]=[col[:3]+[a] for col,a in zip(self.col[-4:],opacity)]
        inner,outer=corners(0),corners(blur)
        patch(inner,[alpha]*4)
        for i in range(4):
            patch([inner[i-1],outer[i-1],outer[i],inner[i]],[alpha,0,0,alpha])

    def bone(self,name,pos,parent=0):
        self.joint=len(self.bones)
        self.bones.append(pos)
        base=self.bones[parent-1] if parent else (0,0,0)
        self.d['nodes'][parent].setdefault('children',[]).append(self.joint+1)
        self.d['nodes'].append(dict(name=name,translation=[a-b for a,b in zip(pos,base)]))
        return self.joint+1

    def acc(self,values,shape,dtype='<f4',bounds=False):
        data=np.array(values,dtype=dtype)
        views,acc=self.d['bufferViews'],self.d['accessors']
        self.buf.extend(bytes(-len(self.buf)%4))
        view=dict(buffer=0,byteOffset=len(self.buf),byteLength=data.nbytes)
        self.buf.extend(data.tobytes())
        props=dict(bufferView=len(views),componentType={'<f4':5126,'<u2':5123,'u1':5121}[dtype],
                   count=len(values),type=shape)
        if bounds:
            props.update(min=data.min(0).reshape(-1).tolist(),max=data.max(0).reshape(-1).tolist())
        views.append(view)
        acc.append(props)
        return len(acc)-1

    def save(self,key,out,catalog):
        d=self.d
        shadow=None
        for name,(v,col,tri,joints) in self.parts.items():
            assert len(v)<65535
            attrs=dict(POSITION=self.acc(v,'VEC3',bounds=True),COLOR_0=self.acc(col,'VEC4','u1'))
            d['accessors'][attrs['COLOR_0']]['normalized']=True
            node=dict(name=name,mesh=len(d['meshes']))
            if self.bones:
                attrs.update(JOINTS_0=self.acc(joints,'VEC4','<u2'),
                             WEIGHTS_0=self.acc([[1,0,0,0]]*len(v),'VEC4'))
                node['skin']=0
                matrices=[]
                for pos in self.bones:
                    mat=np.eye(4)
                    mat[3,:3]=-np.array(pos)
                    matrices.append(mat.flatten())
                d['skins']=[dict(inverseBindMatrices=self.acc(matrices,'MAT4'),
                                 joints=list(range(1,len(self.bones)+1)),skeleton=1)]
            mat=self.material(name,attrs,v)
            if name.startswith('Shadow'):
                if shadow is None:
                    shadow=len(d['materials'])
                    d['materials'].append(dict(name='Shadow',alphaMode='BLEND'))
                mat=shadow
            d['meshes'].append(dict(name=name,primitives=[dict(attributes=attrs,material=mat,
                                                indices=self.acc(tri,'SCALAR','<u2'))]))
            d['nodes'][0]['children'].append(len(d['nodes']))
            d['nodes'].append(node)
        self.buf.extend(bytes(-len(self.buf)%4))
        d['buffers']=[{'byteLength':len(self.buf)}]
        js=json.dumps(d,separators=(',',':')).encode()
        js+=b' '*(-len(js)%4)
        data=struct.pack('<4sIIII',b'glTF',2,28+len(js)+len(self.buf),len(js),0x4e4f534a)+js
        data+=struct.pack('<II',len(self.buf),0x004e4942)+self.buf
        (out/(key+'.glb')).write_bytes(data)
        bounds={}
        for mesh in d['meshes']:
            pos=d['accessors'][mesh['primitives'][0]['attributes']['POSITION']]
            bounds[mesh['name']]=[pos['min'],pos['max']]
        section=int(key[len("section"):]) if key.startswith('section') else 0
        assert key not in catalog
        catalog[key]=dict(path='assets/'+key+'.glb',revision=4 if section or key.startswith("harbor") else 3,section=section,
            **(dict(timber=list(self.surfaces)) if section else {}),
            tier={'harbor':'full','harbor-lite':'low'}.get(key,'shared'),
            fallback='harbor-lite' if key=='harbor' else None,
            dependencies=['courier'] if section else [],required=not key.startswith('harbor'),
            material='Harbor',bytes=len(data),bufferBytes=len(self.buf),nodes=list(self.parts),
            localPivot=[0,0,0],bounds=bounds,clips=[a['name'] for a in d.get('animations',[])])

def running_clips(a):
    # Mirror the stride halfway through. The planted leg extends before push-off
    # and the trailing heel folds up under the hip during recovery.
    leg=[(32,-20),(16,-32),(-8,-19),(-29,-12),(-34,-40),(-18,-85),
         (10,-104),(38,-97),(56,-79),(63,-60),(57,-36),(44,-20)]
    def stride(i):
        swing=m.cos(tau*(i-.7)/12)
        return (-11-2*m.sin(tau*i/6),8,-15-37*swing,76-10*swing,*leg[i],
                -15+37*swing,76+10*swing,*leg[(i+6)%12])
    clips={'Idle':(2.7,[(-4,3,-6,15,3,-6,-7,16,4,-7),(-2,2,-8,19,3,-6,-5,15,4,-7)]),
           'Run':(.62,[stride(i) for i in range(12)]),
           'Takeoff':(.17,[(-19,12,-48,57,31,-50,66,42,47,-78),(-14,12,-31,53,4,-35,96,18,70,-78)]),
           'Flight':(.61,[(-14,12,-31,53,4,-35,96,18,70,-78),(-10,4,-32,49,11,-67,76,29,63,-74),
                          (-4,2,-9,32,23,-41,32,45,28,-38),(0,-3,5,20,19,-23,1,27,11,-24)]),
           'Land':(.15,[(-9,4,-8,37,22,-35,4,32,18,-28),(-29,17,-30,42,43,-74,-21,37,37,-65),
                         (-7,4,4,17,9,-14,-5,17,8,-12)]),
           'Stumble':(.4,[(20,3,76,30,-18,-34,77,30,15,-25),(-30,15,20,40,48,-76,84,40,5,-42)]),
           'Rescue':(.55,[(6,-9,133,15,27,-52,156,5,-22,-20),(8,-10,159,8,-12,-10,127,21,23,-52)])}
    heights={'Idle':[0,-.007,0],'Run':[-.036,-.037,-.018,.021,.048,.026]*2+[-.036],
             'Land':[-.036,-.149,-.008],'Stumble':[-.023,-.114,-.023]}
    d=a.d
    d['animations']=[]
    for name,(duration,frames) in clips.items():
        if name not in ('Takeoff','Flight','Land'):
            frames.append(frames[0])
        time=a.acc(np.linspace(0,duration,len(frames)),'SCALAR',bounds=True)
        channels,samplers=[],[]
        for i in range(10):
            angles=[m.radians(f[i])/2 for f in frames]
            values=[[m.sin(v),0,0,m.cos(v)] for v in angles]
            samplers.append(dict(input=time,output=a.acc(values,'VEC4')))
            channels.append(dict(sampler=i,target=dict(node=i+2,path='rotation')))
        offsets=heights.get(name,[0]*len(frames))
        values=[[0,.92+v,0] for v in offsets]
        samplers.append(dict(input=time,output=a.acc(values,'VEC3')))
        channels.append(dict(sampler=10,target=dict(node=1,path='translation')))
        d['animations'].append(dict(name=name,channels=channels,samplers=samplers))
