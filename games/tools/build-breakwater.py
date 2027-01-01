"""Bake the original Breakwater art, movement clips and matching deck catalog.
Run with Python 3 + NumPy + Pillow. No DCC, network or runtime mesh generation needed.
"""
import json
import math as m
import struct
from pathlib import Path
from random import Random
import numpy as np
from breakwater_hazards import attackers, expansion, layout
from harbor_materials import sky, timber, waves

ROOT = Path(__file__).resolve().parents[1] / "study-session-games/breakwater-rush-3d-playcanvas"
OUT = ROOT / 'assets'
OUT.mkdir(exist_ok=True)
navy, ink, blue, sea = '17314c','0b2140','166b95','13b9bf'
mint, coral, gold, white = '58f8df','ff543d','ffba37','fff7df'
sand, wood, dark = 'f5bc76','cb7344','7b4232'
tau = 2*m.pi
catalog = {}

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

    def save(self,key):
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
        (OUT/(key+'.glb')).write_bytes(data)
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

def runner():
    a=Model()
    a.part('Courier')
    b,c=a.block,a.drum
    l=a.loft
    suit,trim,vest='16314b','32718b','ff5a23'
    hip=a.bone('Pelvis',(0,.92,0))
    l(0,0,[(.812,.154,.102,0),(.89,.19,.14,.015),(1,.165,.115,0)],suit)
    body=a.bone('Vest',(0,.99,0),hip)
    l(0,0,[(.94,.16,.114,0),(1.12,.174,.131,0),(1.38,.237,.14,0),
           (1.45,.176,.117,0),(1.49,.075,.085,0)],suit)
    l(0,0,[(1,.175,.135,0),(1.04,.192,.155,0),(1.32,.227,.165,0),
           (1.415,.202,.146,0),(1.45,.15,.113,0)],vest)
    for y,w,d,t,col in [(1.064,.2,.16,.055,ink),(1.22,.221,.17,.021,ink),
                         (1.29,.231,.171,.049,white)]:
        l(0,0,[(y,w,d,0),(y+t,w,d,0)],col)
    for side in [-1,1]:
        b(side*.122,1.26,.131,.042,.334,.042,ink)
        b(side*.122,1.16,.154,.055,.048,.016,'879eaa')
        b(side*.122,1.16,.164,.034,.029,.012,ink)
    b(0,1.331,.171,.13,.026,.018,ink)
    b(0,1.31,.171,.1,.014,.018,ink)
    c(0,1.505,0,.073,.14,'9e5d41')
    head=a.bone('Helmet',(0,1.53,0),body)
    l(0,0,[(1.51,.062,.074,-.03),(1.57,.097,.108,-.016),(1.7,.101,.115,0)],'b77951')
    l(0,0,[(1.56,.094,.092,.021),(1.62,.123,.139,0),(1.67,.12,.137,0)],ink)
    l(0,0,[(1.62,.13,.146,0),(1.7,.132,.147,0),(1.765,.098,.114,0),
           (1.795,.055,.062,0),(1.8,.021,.025,0)],'ffb114',16)
    b(0,1.618,-.119,.19,.065,.053,'275575')
    b(0,1.661,.146,.097,.033,.008,white)
    for side in [-1,1]:
        b(side*.074,1.708,.11,.032,.019,.026,ink)
        b(side*.109,1.612,0,.031,.092,.076,gold)
        x=side*.254
        upper=a.bone('Sleeve'+str(side),(x,1.39,0),body)
        l(x,0,[(1.066,.059,.059,0),(1.27,.079,.085,0),(1.387,.083,.088,0),
               (1.437,.05,.055,0)],suit)
        c(x,1.31,0,.086,.038,trim)
        c(x,1.355,0,.087,.019,white)
        a.bone('Glove'+str(side),(x,1.093,0),upper)
        l(x,0,[(.83,.041,.044,0),(.994,.064,.069,0),(1.095,.063,.062,0),
               (1.132,.046,.051,0)],trim)
        c(x,.84,0,.052,.05,ink)
        l(x,0,[(.712,.037,.04,-.013),(.753,.055,.066,-.013),(.82,.046,.048,0)],ink)
        c(x,.804,0,.056,.049,gold)
        x=side*.102
        thigh=a.bone('Thigh'+str(side),(x,.91,0),hip)
        l(x,0,[(.462,.068,.07,0),(.659,.093,.11,0),(.82,.104,.127,0),
               (.925,.087,.096,0)],suit)
        c(x,.533,0,.084,.031,trim)
        a.bone('Leg'+str(side),(x,.501,0),thigh)
        l(x,0,[(.102,.042,.046,0),(.25,.053,.061,.012),(.361,.074,.08,.019),
               (.49,.071,.076,0),(.54,.054,.06,0)],'1f465b')
        c(x,.295,.016,.071,.052,'45a8af')
        c(x,.224,.007,.06,.023,white)
        l(x,0,[(.024,.073,.146,-.05),(.082,.075,.145,-.05),(.122,.067,.087,-.007),
               (.154,.059,.064,0)],coral)
        l(x,0,[(.003,.071,.139,-.052),(.037,.078,.152,-.052)],white)
        b(x,.084,.086,.062,.023,.015,ink)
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
    a.save('courier')

def shoreline(a,rng,detail):
    # Continuous, uneven ridges with different stone, grass and forest bands.
    for side in (-1,1):
        prev=None
        for i in range(111 if detail else 56):
            z=22-i*(2.4 if detail else 4.8)
            shore=20+3*m.cos(z*.16+side)+rng.uniform(-1.7,1.7)
            height=4+1.7*m.sin(z*.28+side)+rng.random()*2
            peak=14+6*m.sin(z*.137)+3*m.cos(z*.32+side)+rng.random()*5
            row=[(side*(shore+dx),y,z+rng.uniform(-.35,.35)) for dx,y in
                 [(-3,-2.4),(-1,-1.09),(0,.13),(2,height*.86),(3,height),
                  (11,height+2),(19,peak*.78),(27,peak),(34,peak*.69)]]
            if prev:
                for j,palette in enumerate([
                    ('364d52','425c63'),('7e8783','5e7476'),('867d71','76796e','616c70'),
                    ('667c42','799555'),('407057','557545'),('37625a','557456'),
                    ('697c7a','54686a','567077'),('607074','727b7f')]):
                    for tri in [(prev[j],prev[j+1],row[j]),(row[j],prev[j+1],row[j+1])]:
                        a.face(rng.choice(palette),*(tri if side>0 else tri[::-1]))
            prev=row
            if i%2==0:
                x=side*(shore+3)
                for k in range(2 if detail else 1):
                    h=rng.uniform(2.5,5.8)
                    tree=rng.choice(['285a48','225145','34604a'])
                    a.drum(x,height+h*.32,z,h*.218,h,tree,6,.023)
                    a.drum(x,height+h*.65,z,h*.171,h*.79,tree,6,.024)
                    x+=side*4
            if detail and i%2==1:
                a.drum(side*(shore-2),-1.38,z,rng.uniform(.6,2),rng.uniform(.5,2),
                       rng.choice(['61655f','556668']),6,.4)

def harbor(detail):
    a=Model()
    b,c=a.block,a.drum
    rng=Random(893)
    size=512 if detail else 256
    for name,y,scale,opacity in [('Water',-1.60,11,1),('Ripple',-1.589,7,.28)]:
        a.surface(name,waves(size),lambda x,y,z:(x/scale,z/scale),opacity)
        a.face('ffffff',(-140,y,-292),(-140,y,50),(140,y,50),(140,y,-292))
    a.surface('Sky',sky(size),lambda x,y,z:(.5+x/91, .22+y/36))
    a.face('ffffff',(-205,-7,-91),(205,-7,-91),(205,27,-91),(-205,27,-91))
    a.part('Coast')
    shoreline(a,rng,detail)
    # Outer headland beyond the finish.
    for j in range(-8,9):
        x=j*5
        height=13+6*m.sin(j*.78)+rng.uniform(-2,3)
        c(x,height*.5-2,-231,12,height,'527779',8,1.7)
    for side in (-1,1):
        for j in range(25):
            x,z=side*rng.uniform(7,9),-j*8
            c(x,-1.42,z,.29,.48,'f04925',8,.16)
            c(x,-1.24,z,.196,.09,white,8,.169)
            c(x,-1.066,z,.074,.24,coral,8)
    # Harbor beacon and two distant sails.
    c(-6,-.8,-206,6,4,'477685',9,4.6)
    for i in range(5):
        c(-6,2+i*1.7,-206,1.96-i*.16,1.7,[white,coral][i%2],14,1.8-i*.16)
    c(-6,9.86,-206,1.72,.37,ink,14)
    c(-6,10.7,-206,1,1.4,'ffde6c',14)
    c(-6,11.85,-206,1.55,1.1,coral,14,.06)
    a.part('ShadowShore')
    for side in [-1,1]:
        for i in range(26):
            z=5-i*9
            a.shade(side*(21+2*m.cos(z*.16+side)),-1.56,z,6,7,74,4)
    a.part('Boats')
    for x,z in [(11,-23),(-13,-12),(-9,-54),(13,-69),(-10,-95),(10,-119),(-11,-148),(12,-173)]:
        a.loft(x,z,[(-1.8,1.38,.39,0),(-1.36,1.94,.57,0),(-1.14,2.1,.6,0)],navy)
        a.loft(x,z,[(-1.26,2.02,.607,0),(-1.1,2.11,.617,0)],white)
        c(x,1.12,z,.044,4.7,wood,6)
        a.face(white,(x+.06,-.78,z),(x+1.89,-.61,z),(x+.06,3.37,z))
        a.face(white,(x-1.72,-.73,z),(x-.08,-.7,z),(x-.08,2.75,z))
        a.face(coral,(x-.08,1.36,z+.01),(x-.08,2.75,z+.01),(x-.73,1.36,z+.01))
    # Radial alpha falloff, drawn once. No shadow map or dynamic light.
    a.part('Shadow')
    def rim(k):
        return (.45*m.sin(k*tau/24),0,.38*m.cos(k*tau/24))
    for i in range(24):
        a.face('13202b',(0,0,0),rim(i),rim(i+1))
        for index,opacity in enumerate([200,0,0],-3):
            a.col[index]=a.col[index][:3]+[opacity]
    a.part('Drop')
    c(0,0,0,.066,.24,'d4fbff',6,.022)
    a.part('Trail')
    b(0,0,0,.176,.018,.27,white)
    attackers(a)
    a.save('harbor' if detail else 'harbor-lite')

def deck(a,x,z,w,d,take=None,edge=sea):
    b=a.block
    b(x,-.63,z,w-.09,1.05,d-.09,navy)
    for side in [-1,1]:
        for end in [-1,1]:
            px,pz=x+side*(w/2-.34),z+end*(d/2-.27)
            a.drum(px,-1.14,pz,.165,1.26,'514335',8)
            a.drum(px,-1.46,pz,.174,.36,'302e2d',8)
            a.drum(px,-1.08,pz,.17,.12,'7b8486',8)
    b(x,-.25,z,w+.035,.22,d+.035,edge)
    b(x,-.065,z,w,.13,d,sand)
    for j in [-1,1]:
        b(x+j*(w/2-.085),.012,z,.17,.024,d,edge)
    name=a.name
    a.part('Shadow'+name)
    a.shade(x+.29,-1.54,z-.31,w+.14,d-.05,138,.52)
    if w==6 and z==-2:
        for side in [-1,1]:
            for j in [0,1,2]:
                px,pz=side*2.85,-j*1.58-.3
                a.shade(px+.09,.028,pz-.11,.26,.37,98,.105)
    a.part(name)
    count=round(d/.41)
    for k in range(count):
        seam=z-d/2+d*k/count
        b(x,.002,seam+.009,w-.33,.004,.018,'6f422d')
        for sign in [-1,1]:
            px,pz=x+sign*(w/2-.243),seam+.2
            a.face('5e5344',(px-.021,.005,pz),(px,.005,pz+.021),
                   (px+.021,.005,pz),(px,.005,pz-.021))
    if take is not None:
        for k in range(-4,5):
            b(x+k*w*.093,.012,-take,.06*w,.022,.16,white)
    # Inset landing diamond, baked into the platform mesh.
    v=z+d*.29
    a.face(mint,(x-.22,.017,v),(x,.017,v+.23),(x+.22,.017,v),(x,.017,v-.23))

# Shared dimensions are exported with the models so hazard positions, hit
# tests and jump stripes agree in the game and in the offline replays.
geometry = dict(arches=[8,16], pivot=4.6, cable=3.55, buoy=.82,
                barrels=[8.5,15.5], radius=.37, jumpLead=2,
                bends=[[4,0],[8,2],[16,-2],[20,0]], bridgeWidth=2.8,
                rafts=[8.5,15.5], raftLead=.75)

def arch(a,z,h,color):
    b,c=a.block,a.drum
    for side in (-1,1):
        x=side*2.56
        c(x,h/2-.36,z,.148,h+.9,navy)
        for y in (.25,.54,.83):
            c(x,y,z,.16,.14,color)
        c(x,h,z,.22,.4,ink)
        c(x,h+.26,z,.16,.16,white)
        b(x,h-.48,z,.24,.56,.27,color)
    a.pad(-2.65,2.65,h,z,.135,ink)
    for j in range(-3,4):
        a.pad(j*.68-.18,j*.68+.18,h,z,.144,color)

def swing(a):
    deck(a,0,-12,4.6,16,edge=gold)
    for i,s in enumerate(geometry['arches']):
        arch(a,-s,geometry['pivot'],gold)
        for j in range(-5,6):
            a.block(j*.4,.014,-s,.28,.025,.27,gold)
        a.part('Bell'+str(i))
        length,r=geometry['cable'],geometry['buoy']
        a.drum(0,-length*.5,0,.045,length,ink)
        a.drum(0,-length+.86,0,.19,.29,gold)
        # Suspended, padded spherical buoy with a double reflective band.
        for j in range(-6,6):
            def ring(k):
                t=k*m.pi/12
                w=max(.01,r*m.cos(t))
                return (-length+r*m.sin(t),w,w,0)
            color=white if j in (-2,1) else coral if j not in (-6,5) else ink
            a.loft(0,0,[ring(j),ring(j+1)],color,18)
        a.part('Course')

def rollers(a):
    b=a.block
    deck(a,0,-12,4.4,16,edge=blue)
    for i,s in enumerate(geometry['barrels']):
        for j in range(-4,5):
            b(j*.41,.018,geometry['jumpLead']-s,.26,.025,.16,white)
        for side in (-1,1):
            x=side*2.27
            b(x,.15,-s,.16,.3,2.32,navy)
            for k in (-1,1):
                b(x,.32,-s+k,.24,.46,.29,gold)
        a.part('Roll'+str(i))
        r=geometry['radius']
        a.pad(-2.22,2.22,0,0,r,coral)
        for j in (-2,-1,0,1,2):
            a.pad(j*.88-.095,j*.88+.095,0,0,r+.006,white)
        for k in range(4):
            y,z=[(r,0),(-r,0),(0,r),(0,-r)][k]
            b(0,y,z,4.44,.06,.06,ink)
        for side in (-1,1):
            a.pad(side*2.15-.09,side*2.15+.09,0,0,r+.03,gold)
        a.part('Course')

def gates(a):
    b=a.block
    deck(a,0,-12,4.6,16,edge=sea)
    for i,s in enumerate(geometry['arches']):
        arch(a,-s,5.6,sea)
        for side in (-1,1):
            b(side*2.44,2.7,-s,.17,5.4,.24,blue)
            for h in range(1,6):
                b(side*2.44,h,-s,.2,.06,.27,white)
        for k in (-1,0,1):
            b(0,.012,-s+.7+k*.17,4.28,.024,.08,gold)
        a.part('Gate'+str(i))
        b(0,.16,0,4.86,.32,.36,navy)
        for j in range(-5,6):
            b(j*.43,.16,0,.2,.33,.37,gold)
        for j in range(-6,7):
            b(j*.38,1.31,0,.067,2.22,.12,blue)
        b(0,2.43,0,4.86,.2,.25,sea)
        a.part('Course')

def switchback(a):
    # Shear only the newly baked boards and their contact patches.
    knots=geometry['bends']
    for (start,x0),(end,x1) in zip(knots,knots[1:]):
        startIndices={name:len(arrays[0]) for name,arrays in a.parts.items()}
        deck(a,0,-(start+end)/2,geometry['bridgeWidth'],end-start,edge=coral)
        for j in range(1,end-start):
            z=-start-j
            a.face(white,(-.26,.022,z+.12),(.26,.022,z+.12),(0,.022,z-.18))
        for name,(v,_,_,_) in a.parts.items():
            for j in range(startIndices[name],len(v)):
                x,y,z=v[j]
                v[j]=(x+x0+(x1-x0)*(-z-start)/(end-start),y,z)
    for s,x in knots[1:-1]:
        for side in (-1,1):
            a.drum(x+side*1.38,.35,-s,.092,1.1,ink)
            a.drum(x+side*1.38,.92,-s,.128,.26,gold)

def shuttles(a):
    for j,x in enumerate((-2.36,2.36)):
        a.block(x,-.73,-12,.13,.16,16,navy)
        for s in range(5,20,2):
            a.drum(x,-.65,-s,.12,.16,white)
    for i in range(2):
        a.surface('Raft'+str(i),timber(),lambda x,y,z:(x/4,(z+y)/2))
        deck(a,0,0,4,5,2.5-geometry['raftLead'],gold)
        for side in (-1,1):
            a.block(side*2.12,-.36,0,.32,.58,4.88,sea)
            for z in (-1.66,0,1.66):
                a.block(side*2.12,-.36,z,.34,.62,.21,white)
        for sign in (-1,1):
            z=-.36*sign
            a.face(navy,(-sign*.32,.024,z),(sign*.32,.024,z),(0,.024,z-sign*.44))

def section(n):
    a=Model()
    b,c=a.block,a.drum
    def surface(name):
        a.surface(name,timber(),lambda x,y,z:(x/4,(z+y)/2))
    surface('Course')
    deck(a,0,-2,6,4,{1:2.99,3:3.08,10:3.08,12:3.08,17:3.08}.get(n))
    deck(a,0,-22,6,4,edge=gold)
    for sign in [-1,1]:
        x=sign*2.67
        b(x,1.68,-21,.23,3.52,.25,ink)
        b(x,1.69,-21,.27,1.67,.28,mint)
        for k in range(3):
            b(x,.31+k*.19,-21,.3,.1,.3,white)
        for j in [0,1,2]:
            c(sign*2.85,.12,-j*1.58-.3,.137,.88,navy)
            c(sign*2.85,.59,-j*1.58-.3,.145,.13,white)
    a.part('Finish')
    b(0,3.59,-21,5.65,.44,.32,navy)
    for i in range(22):
        b((i-10.5)*.25,3.6,-20.82,.25,.25,.05,white if i%2 else ink)
    a.part('Beacon')
    for j in [-1,1]:
        c(j*2.68,4.25,-21,.37,.84,gold,8,.14)
        b(j*2.68,4.17,-21,.28,.21,.88,white)
    a.part('Course')
    if n==1:
        for x,start,end,mark in steps:
            deck(a,x,-(start+end)*.5,4.4,end-start,mark,coral)
    if n==2:
        deck(a,0,-12,4.4,16,11.3)
        c(-3.4,-.27,-12,.68,2.55,coral)
        c(-3.4,1.05,-12,.73,.26,gold)
        # Mark the sweep boundary with a dashed arc on the deck.
        for i in range(-10,11):
            x=-3.4+6.4*m.cos(.1*i)
            if abs(x)<2.16:
                b(x,.016,-12+6.4*m.sin(.1*i),.19,.018,.22,coral)
        a.part('Spar')
        a.pad(0,6.4,0,0,.147,coral)
        for j in range(8):
            a.pad(.49+j*.78,.71+j*.78,0,0,.152,white)
        a.pad(6.1,6.4,0,0,.158,gold)
    if n==3:
        for j in range(2):
            a.part('Course')
            z=8.5+7*j
            b(0,-1.5,-z,7,.08,.22,mint)
            surface('Ferry'+str(j))
            deck(a,0,0,3.2,5,1.6,blue)
            a.part('Arrow'+str(j))
            b(-.16,.018,0,1,.017,.18,navy)
            a.face(navy,(.29,.032,-.31),(.29,.032,.31),(.78,.032,0))
            surface('Ferry'+str(j))
            for side in [-1,1]:
                b(side*1.65,-.2,0,.18,.27,4.8,gold)
    if n==4:
        deck(a,0,-12,3.6,16)
        for j in range(2):
            x,z=(-1+2*j)*2.3,-8-6*j
            b(x,.45,z,.58,1.8,2.25,navy)
            for i in range(5):
                b(x,.1+i*.25,z,.68,.105,1.98,blue)
            for i in range(4):
                b(0,.013,z-.8+i*.5,3.39,.02,.12,gold)
            a.part('Wind'+str(j))
            for i in range(4):
                b(0,.42+.2*i,.32*(i-1.5),3.72,.021,.047,white)
            a.part('Flag'+str(j))
            b(0,0,0,.9,.25,.26,coral)
            b(0,0,0,.27,.26,.27,white)
            a.part('Course')
    if n==5:
        deck(a,0,-6.2,4.4,4.4)
        deck(a,0,-16.2,5,7.6,15.32)
        b(0,.025,-7.95,4.4,.048,.9,mint)
        for i in range(-3,4):
            x=i*.56
            a.face(blue,(x-.22,.055,-7.76),(x+.22,.055,-7.76),(x,.055,-8.21))
        for side in (-1,1):
            b(side*2.43,1.8,-17.2,.12,3.6,.12,navy)
        for side in (-1,1):
            b(side*2.43,3.6,-17.2,.35,.15,.35,gold)
        a.part('Hurdle')
        a.pad(-2.5,2.5,.275,-17.2,.27,coral)
        for i in range(-4,5):
            a.pad(i*.54-.095,i*.54+.095,.275,-17.2,.275,white)
    extra={6:swing,7:rollers,8:gates,9:switchback,10:shuttles}
    if n in extra:
        extra[n](a)
    if n>10:
        expansion(a,n,deck,arch)
    a.save('section'+str(n))

steps=[[-.6,5.6,9.2,8.12],[.6,11,14.6,13.52],[0,16.4,18.4,17.84]]
runner()
harbor(True)
harbor(False)
(OUT/'timber.jpg').write_bytes(timber())
for i in range(1,21):
    section(i)
assert set(catalog)=={'courier','harbor','harbor-lite',*('section'+str(i) for i in range(1,21))}
assert catalog['courier']['clips']==['Idle','Run','Takeoff','Flight','Land','Stumble','Rescue']
assert catalog['harbor']['nodes']==catalog['harbor-lite']['nodes']
assert abs(catalog['section2']['bounds']['Spar'][1][0]-6.4)<.001
for item in catalog.values():
    assert all(dep in catalog for dep in item['dependencies'])
    if item['fallback']:
        assert catalog[item['fallback']]['fallback'] is None
(ROOT/'src/catalog.js').write_text('// Generated by the offline art build.\nexport const assets = '+
        json.dumps(catalog,indent=2)+';\nexport const steps = '+json.dumps(steps)+';\n'+
        'export const geometry = '+json.dumps({**geometry,**layout})+';\n')
