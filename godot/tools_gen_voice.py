import wave, struct, math, random
SR=22050
random.seed(4)
def voice(dur, f0s, f1s, form, amp=0.6, breath=0.08, vib=0.0, name="x"):
    n=int(dur*SR); out=[]
    ph=0.0
    for i in range(n):
        t=i/n
        f0=f0s[0]+(f0s[1]-f0s[0])*t
        f0*= 1+vib*math.sin(i/SR*2*math.pi*5.5)
        ph+=f0/SR
        # formants morph
        fa=[form[0][k]+(form[1][k]-form[0][k])*t for k in range(3)]
        s=0.0
        h=1
        while f0*h<4500:
            fr=f0*h
            g=0
            for k,(fc,bw,gain) in enumerate(zip(fa,(90,110,160),(1.0,0.6,0.35))):
                g+=gain*math.exp(-((fr-fc)/bw)**2)
            s+=g/h**0.6*math.sin(2*math.pi*ph*h)
            h+=1
        s+=breath*(random.random()*2-1)
        env=min(1,i/(0.02*SR))*min(1,(n-i)/(0.12*SR))*(1-0.3*t)
        out.append(s*env)
    m=max(abs(x) for x in out) or 1
    with wave.open(name+".wav","w") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h",int(max(-1,min(1,x/m*amp))*32767)) for x in out))
A=(750,1150,2600); O=(500,900,2500); E=(500,1900,2600); I=(300,2200,3000)
# male pain grunts
for i in range(3):
    voice(0.35+0.05*i,(150-10*i,105),(0,0),(A,O),0.7,0.12,0.02,"sounds/pain_%d"%i)
# female screams
for i in range(2):
    voice(0.9+0.2*i,(520+40*i,700),(0,0),(A,E),0.7,0.1,0.04,"sounds/scream_%d"%i)
# death groan
voice(1.0,(130,70),(0,0),(O,(400,700,2400)),0.7,0.15,0.03,"sounds/death")
# shouts (male "hey")
voice(0.5,(160,190),(0,0),(E,A),0.7,0.1,0.02,"sounds/shout")
