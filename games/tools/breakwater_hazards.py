"""Offline obstacle and drone meshes for Breakwater Rush."""
import math as m
from harbor_materials import timber

ink, navy, sea, gold = '0b2140', '17314c', '13b9bf', 'ffba37'
mint, coral, white, violet = '58f8df', 'ff543d', 'fff7df', '7652c9'

# Distances from the start of a 24 m section. Export these with the meshes.
layout = dict(posts=[8,16], hops=[7,12,17], hopRadius=1.68,
              wheels=[8.5,15.5], wheelRadius=2.62, pads=[5.8,12.4],
              beltDepth=3.6, portal=1.95, dropTime=1.46, blastRadius=1.05)


def stripe(a,s,w=4):
    for j in range(-4,5):
        a.block(j*w*.1,.017,-s,.06*w,.026,.16,white)


def disk(a,r,color):
    for y,h,radius,col in [(-1.01,1.22,r*.72,navy),(-.45,.6,r,ink),
                           (-.24,.29,r+.015,color),(-.065,.13,r,'dfab68')]:
        a.drum(0,y,0,radius,h,col,32)
    for j in range(16):
        t=j*m.pi/8
        a.drum((r-.16)*m.sin(t),.009,(r-.16)*m.cos(t),.061,.018,white,6)
    a.drum(0,.015,0,.22,.03,mint,12)


def expansion(a,n,deck,arch):
    b,c=a.block,a.drum
    if n in (11,13,14,15,16,19):
        deck(a,0,-12,4.6,16,edge=violet if n in (13,19) else sea)
    if n==11:
        for i,s in enumerate(layout['posts']):
            side=1 if i else -1
            b(side*2.8,.38,-s,.96,2.2,1.66,navy)
            a.part('Punch'+str(i))
            b(side*2,.83,0,4,.34,.34,ink)
            b(side*.32,.83,0,.67,1.62,1.24,coral)
            for y in (.32,1.33):
                b(side*.32,y,0,.69,.13,1.26,white)
            a.part('Course')
    if n==12:
        for i,s in enumerate(layout['hops']):
            a.part('Float'+str(i))
            disk(a,layout['hopRadius'],[coral,gold,sea][i])
            stripe(a,1,2.15)
    if n==13:
        for i,s in enumerate(layout['posts']):
            side=1 if i else -1
            a.part("Door"+str(i))
            b(side*.99,1.35,0,2.62,2.7,.46,violet)
            for k in range(7):
                b(side*.99,.2+k*.38,.24,2.55,.055,.04,white)
            b(-side*.31,1.35,0,.11,2.7,.55,gold)
            a.part("Course")
            x=-side*1.3
            a.face(mint,(x-.52,.03,-s+1),(x+.52,.03,-s+1),(x,.03,-s+.3))
    if n==14:
        a.part('Breaker')
        for k in range(-9,10):
            x=k*.25
            b(x,.25,0,.256,.5,.42,'1286c4')
            c(x,.48,.035,.164,.22,sea,8)
            c(x,.62+.053*m.sin(k*3),.11,.163,.14,white,8,.095)
    if n==15:
        for i,s in enumerate(layout['posts']):
            side=-1 if i else 1
            b(0,.016,-s,4.53,.03,layout['beltDepth'],ink)
            for k in range(-5,6):
                b(.4*k,.034,-s,.032,.01,layout['beltDepth'],sea)
            a.part('Belt'+str(i))
            for k in range(-2,3):
                for j in (-1,0,1):
                    x,z=k*.79,j*.93
                    a.face(gold,(x-side*.21,.048,z-side*.32),(x-side*.21,.048,z+side*.32),(x+side*.24,.048,z))
            a.part('Course')
    if n==16:
        for i,s in enumerate(layout['posts']):
            stripe(a,s-2)
            b(0,.014,-s,4.57,.028,.8,ink)
            a.part('Piston'+str(i))
            for k in range(-3,4):
                c(k*.65,-.74,0,.309,1.48,coral,10)
                c(k*.65,-.081,0,.32,.16,gold,10)
                c(k*.65,.004,0,.203,.015,ink,10)
            a.part('Course')
    if n==17:
        for i in range(2):
            a.part('Wheel'+str(i))
            disk(a,layout['wheelRadius'],violet)
            for k in range(8):
                t=k*m.pi/4
                def spoke(r,d):
                    return (r*m.cos(t)-d*m.sin(t),.021,r*m.sin(t)+d*m.cos(t))
                a.face(ink,spoke(.32,-.07),spoke(.32,.07),spoke(2.3,.18),spoke(2.3,-.18))
            a.part('Course')
            stripe(a,layout['wheels'][i]+1.55,2.68)
    if n==18:
        for i in range(3):
            a.surface('Tile'+str(i),timber(),lambda x,y,z:(x/4,(z+y)/2))
            deck(a,0,0,4.5,16/3,edge=coral)
            for k in range(-3,4):
                b(k*.55,.018,-2.33,.31,.036,.19,coral)
    if n==19:
        for i,s in enumerate(layout['posts']):
            arch(a,-s,3.64,sea)
            a.part('Door'+str(i))
            for side in (-1,1):
                x=side*(layout['portal']/2+1.34)
                b(x,1.63,0,2.68,3.26,.36,navy)
                for j in range(6):
                    b(x,.31+.49*j,.2,2.58,.24,.06,sea)
                b(side*layout['portal']/2,1.63,0,.07,3.26,.43,mint)
            a.part('Course')
    if n==20:
        for s in layout['pads']:
            deck(a,0,-s+1,4.2,3.6,edge=gold)
            b(0,.028,-s-.25,4.16,.052,.62,mint)
            for k in range(-3,4):
                x=k*.56
                a.face(ink,(x-.21,.06,-s-.07),(x+.21,.06,-s-.07),(x,.06,-s-.48))
        deck(a,0,-18.2,4.2,3.6,edge=gold)


def attackers(a):
    # One reusable drone, a foam projectile and the targeting rings.
    b,c=a.block,a.drum
    a.part('Drone')
    a.loft(0,0,[(-.34,.32,.27,0),(-.2,.54,.44,0),(.12,.56,.45,0),
                (.29,.4,.33,0)],coral)
    b(0,.014,.39,.71,.205,.16,ink)
    for side in (-1,1):
        b(.195*side,.024,.48,.17,.074,.035,gold)
        b(.645*side,.1,0,.61,.12,.17,ink)
        c(.87*side,.15,0,.34,.144,navy,16)
        c(.87*side,.24,0,.28,.04,mint,16)
        c(.87*side,.29,0,.08,.08,ink)
    c(0,-.42,0,.215,.31,ink)
    c(0,-.57,0,.22,.112,gold)
    a.part('Foam')
    a.loft(0,0,[(.23*m.sin(i*m.pi/10),.23*m.cos(i*m.pi/10),.23*m.cos(i*m.pi/10),0)
                for i in range(-4,5)],'ff4f29')
    c(0,0,0,.235,.094,white,12)
    for name,r,color in [('Target',layout['blastRadius'],coral),('Fuse',1,white)]:
        a.part(name)
        def point(k,r):
            t=k*m.pi/24
            return (r*m.cos(t),0,r*m.sin(t))
        for i in range(48):
            if name=='Fuse' and i%3==2:
                continue
            a.face(color,point(i,r-.093),point(i+1,r-.093),point(i+1,r),point(i,r))
        if name=='Target':
            b(0,0,0,.37,.008,.078,coral)
            b(0,0,0,.078,.008,.37,coral)
