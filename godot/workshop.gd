extends Node3D

var materials := {}

func block(pos:Vector3, dims:Vector3, tint:String, glow:=0.0) -> void:
	var box := BoxMesh.new()
	box.size = dims
	if not materials.has(tint):
		var mat := StandardMaterial3D.new()
		mat.albedo_color = Color(tint)
		mat.roughness = .42
		mat.metallic = .35
		if glow > 0:
			mat.emission_enabled = true
			mat.emission = Color(tint)
			mat.emission_energy_multiplier = glow
		materials[tint] = mat
	box.material = materials[tint]
	var node := MeshInstance3D.new()
	node.mesh = box
	node.position = pos
	add_child(node)

func lettering(text:String, at:Vector3, size:float, angle:float) -> void:
	var label := Label3D.new()
	label.text = text
	label.font_size = 108
	label.pixel_size = size/108
	label.outline_size = 0
	label.modulate = Color("ffe6bb")
	label.position = at
	label.rotation.y = angle
	add_child(label)

func _ready() -> void:
	var dark := "20272d"
	var iron := "41474b"
	var copper := "bd562a"
	block(Vector3(0,5.63,0),Vector3(26,.13,20),dark)
	for x in range(-12,13,4):
		block(Vector3(x,5.28,0),Vector3(.19,.52,19.8),iron)
		block(Vector3(x,5.02,0),Vector3(.35,.07,19.8),dark)
	for z in range(-8,10,3):
		block(Vector3(0,5.32,z),Vector3(25.9,.26,.16),dark)
		for x in [-8,0,8]:
			block(Vector3(x,4.92,z),Vector3(5,.12,.34),iron)
			block(Vector3(x,4.85,z),Vector3(4.95,.04,.22),"ecf8ff",3.0)
	for side in [-1,1]:
		for z in range(-9,10,3):
			block(Vector3(12.54*side,2.7,z),Vector3(.28,5.2,.26),dark)
		block(Vector3(12.59*side,1.05,0),Vector3(.1,2.1,19.5),iron)
		block(Vector3(12.51*side,2.2,0),Vector3(.12,.18,19.5),copper)
		block(Vector3(12.49*side,2.38,0),Vector3(.1,.04,19.5),"ff8745",1.3)
		for z in [-5,1,7]:
			block(Vector3(12.31*side,3.55,z),Vector3(.1,1.8,.08),"d5eeff",2.0)
	for x in range(-12,13,3):
		block(Vector3(x,2.8,9.52),Vector3(.22,5.35,.24),dark)
	block(Vector3(0,1.15,9.53),Vector3(25,2,.14),iron)
	block(Vector3(0,2.2,9.39),Vector3(25,.18,.1),copper)
	block(Vector3(0,3.55,9.32),Vector3(11,2.26,.15),dark)
	lettering("H E L L R I D E",Vector3(0,3.78,9.22),1.05,PI)
	lettering("C O S T A    L U C E N A     /     M O T O R W O R K S",Vector3(0,3.06,9.21),.22,PI)
	for x in [-9,-7,7,9]:
		block(Vector3(x,.83,9.06),Vector3(1.94,1.29,.72),"8b3022")
		block(Vector3(x,1.52,9.03),Vector3(2,.1,.79),dark)
		for j in 5:
			block(Vector3(x,.48+j*.21,8.68),Vector3(1.67,.04,.07),"999fa1")
	for x in [-4,4]:
		block(Vector3(x,.208,0),Vector3(.085,.012,18),"dfa458")
		for z in [-4,2,7]:
			var light := OmniLight3D.new()
			light.position = Vector3(x*.61,4.36,z)
			light.light_color = Color("ffe6c3") if x<0 else Color("cceaff")
			light.light_energy = 3.2
			light.omni_range = 7.5
			light.omni_attenuation = 1.25
			add_child(light)
