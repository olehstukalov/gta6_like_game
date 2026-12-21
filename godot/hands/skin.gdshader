shader_type spatial;
render_mode diffuse_burley, specular_schlick_ggx;
varying vec3 local;
uniform bool driving;
uniform bool heavy;
void vertex(){ local = VERTEX * 1000.; }
void fragment(){
	vec3 p = local;
	float grain = fract(sin(dot(floor(p*1.9),vec3(3.21,17.41,12.71)))*1835.24);
	float freckles = fract(sin(dot(floor(p*0.61),vec3(3.21,17.41,12.71)))*1835.24);
	float tone = sin(p.z*.12+p.x*.15)*sin(p.y*.21+p.z*.08);
	vec3 skin = mix(vec3(.48,.218,.125),vec3(.62,.292,.177),.46+.21*tone+.19*grain);
	float q = heavy ? 46. : 0.;
	vec3 joint = driving ? vec3(-31.,0.,23.) : vec3(-56.-q,6.,-23.);
	float flush = driving ? length((p-joint).xz) : length(p-joint);
	skin *= mix(vec3(1.,.75,.74),vec3(1.),smoothstep(4.,25.,flush));
	vec3 tip = driving ? vec3(24.,45.,-2.) : vec3(-53.-q,16.,-34.);
	vec3 d=p-tip;
	float nail = length(vec2(d.x/6.4,(d.y-d.z)*.083));
	if(!driving) nail=length(vec2((d.y-d.z)*.081,(d.x+.7*d.y+.7*d.z+10.)*.15));
	float plate = (1.-smoothstep(.88,1.,nail))*smoothstep(5.,8.,d.y+d.z);
	if(!driving) plate=(1.-smoothstep(.88,1.,nail))*smoothstep(5.,9.,-d.x);
	float veins = p.x + (driving ? 12. : 17.) + p.z*(driving ? .20 : .49) + 2.7*sin(.12*p.z)+1.4*sin(.21*p.z);
	float arm = smoothstep(48.,94.,p.z);
	float vessels = (1.-smoothstep(.2,2.1,abs(veins)))*arm;
	skin *= mix(vec3(1.),vec3(.76,.94,.96),vessels*.57);
	skin *= 1.-.23*smoothstep(.988,1.,freckles);
	float wrist = p.z + .5*p.y + .17*p.x;
	float crease = abs(wrist-(driving ? 61. : 41.-q*.5));
	skin *= .89+.11*smoothstep(.0,1.4,crease);
	if(driving){
		float row=abs(mod(p.y+11.,22.)-11.);
		float joints=(1.-smoothstep(3.,11.,row))*(1.-smoothstep(4.,20.,length(p.xz-vec2(-34.,32.))));
		skin *= mix(vec3(.94,.90,.85),vec3(1.,.72,.65),joints);
	}
	ALBEDO=mix(skin,vec3(.78,.45,.34),plate);
	ROUGHNESS=.55+.13*grain-.27*plate;
}
