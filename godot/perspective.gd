extends Node3D

var rifle := Node3D.new()
var launcher := Node3D.new()
var phase := 0.0
var recoil := 0.0
var last_step := 0
var engine := AudioStreamPlayer.new()
var clips := {}
var flash := OmniLight3D.new()
var bob := 0.0
var sway := Vector2.ZERO

func piece(parent: Node3D, at: Vector3, dims: Vector3, color: String, shape := 0, metal := .0) -> MeshInstance3D:
	var m := MeshInstance3D.new()
	if shape == 1:
		var tube := CylinderMesh.new()
		tube.height = 1
		tube.radial_segments = 24
		m.mesh = tube
		m.rotation.x = PI/2
		m.scale = Vector3(dims.x,dims.z,dims.y)
	elif shape == 2:
		m.mesh = SphereMesh.new()
		m.scale = dims
	else:
		m.mesh = BoxMesh.new()
		m.scale = dims
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(color)
	mat.metallic = metal
	mat.roughness = .36 if metal > 0 else .78
	var finish := ""
	if color == "78442b":
		finish = "stock"
		mat.albedo_color = Color("ac7c54")
	elif shape == 2:
		finish = "leather"
		mat.albedo_color = Color("a89e91") if color == "423f38" else Color("524e4b")
	elif metal > .3 and color != "214155":
		finish = "steel"
		mat.albedo_color = Color("727577")
	if finish != "":
		var path := "res://detail/"+finish
		mat.albedo_texture = load(path+".jpg")
		mat.normal_enabled = true
		mat.normal_texture = load(path+"_normal.jpg")
		mat.normal_scale = .48
		mat.roughness_texture = load(path+"_rough.jpg")
		mat.roughness_texture_channel = BaseMaterial3D.TEXTURE_CHANNEL_RED
		mat.roughness = .87
	if color == "214155":
		mat.roughness = .08
		mat.clearcoat_enabled = true
		mat.clearcoat = 1
		mat.clearcoat_roughness = .04
	m.material_override = mat
	m.position = at
	m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	parent.add_child(m)
	return m

func _ready() -> void:
	# Keep the foreground models inside Luke's collision radius.
	scale = Vector3.ONE*.26
	add_child(rifle)
	add_child(launcher)
	var steel := "343941"
	var grip := "1c2024"
	piece(rifle, Vector3(0,0,-.17),Vector3(.085,.108,.54),"78442b")
	piece(rifle,Vector3(0,.06,-.34),Vector3(.068,.068,.62),steel,1,.65)
	piece(rifle,Vector3(0,.06,-.76),Vector3(.039,.039,.49),grip,1,.6)
	piece(rifle,Vector3(0,.06,-1),Vector3(.052,.052,.09),steel,1,.65)
	piece(rifle,Vector3(0,.095,-.31),Vector3(.062,.025,.32),grip)
	for j in 17:
		piece(rifle,Vector3(0,.111,-.16-j*.018),Vector3(.07,.013,.01),steel,0,.4)
	for z in [-.23,-.42]:
		piece(rifle,Vector3(0,.137,z),Vector3(.056,.05,.04),steel,0,.55)
		piece(rifle,Vector3(0,.17,z),Vector3(.098,.098,.034),grip,1,.45)
	piece(rifle,Vector3(0,.17,-.33),Vector3(.084,.084,.44),steel,1,.6)
	for z in [-.13,-.535]:
		piece(rifle,Vector3(0,.17,z),Vector3(.118,.118,.126),grip,1,.42)
		piece(rifle,Vector3(0,.17,z+.046),Vector3(.12,.12,.005),"bc8851",1,.65)
	piece(rifle,Vector3(0,.17,-.066),Vector3(.097,.097,.005),"214155",1,.78)
	piece(rifle,Vector3(0,.22,-.32),Vector3(.05,.042,.05),grip)
	for j in 28:
		var angle := TAU*j/28
		var rib := piece(rifle,Vector3(.06*sin(angle),.17+.06*cos(angle),-.127),Vector3(.004,.006,.052),grip)
		rib.rotation.z = -angle
	piece(rifle,Vector3(.064,.08,-.218),Vector3(.09,.014,.014),steel,0,.7)
	piece(rifle,Vector3(.11,.08,-.218),Vector3(.037,.037,.038),grip,1,.6)
	for i in 12:
		piece(rifle,Vector3(0,.17,-.082-i*.004),Vector3(.121,.121,.002),steel,1,.5)
	piece(launcher,Vector3(0,.025,-.36),Vector3(.185,.185,1.08),"576043",1,.2)
	for z in [-.12,-.55,-.84]:
		piece(launcher,Vector3(0,.025,z),Vector3(.206,.206,.055),grip,1,.4)
	piece(launcher,Vector3(.0,.15,-.55),Vector3(.025,.11,.025),steel)
	for item in [rifle, launcher]:
		var hand := hand_mesh("rifle" if item == rifle else "launcher")
		hand.position = Vector3(0,0,-.43)
		item.add_child(hand)
	add_child(flash)
	flash.position = Vector3(0,.06,-1)
	flash.light_color = Color("ffaf56")
	flash.omni_range = 2.8
	flash.light_energy = 0
	add_child(engine)
	var loop := load("res://sounds/engine.wav") as AudioStreamWAV
	loop.loop_mode = AudioStreamWAV.LOOP_FORWARD
	loop.loop_end = loop.get_length()*loop.mix_rate
	engine.stream = loop

func sound(id: String, db := -10.0) -> void:
	if AudioServer.get_driver_name() == "Dummy": return
	if not clips.has(id):
		clips[id] = load("res://sounds/"+id+".wav")
	var player := AudioStreamPlayer.new()
	add_child(player)
	player.stream = clips[id]
	player.volume_db = db
	player.pitch_scale = randf_range(.96,1.04)
	player.finished.connect(player.queue_free)
	player.play()

func fire() -> void:
	recoil = 1
	flash.light_energy = 4
	sound("shot",-5)

func tick(g,dt:float,driving:bool) -> void:
	visible = g.first_person and not driving and g.carried.is_empty() and not g.aiming
	rifle.visible = g.weapon == 1
	launcher.visible = not rifle.visible
	if driving:
		if not engine.playing and AudioServer.get_driver_name() != "Dummy": engine.play()
		var speed:float = g.car.kmh()
		engine.pitch_scale = .84 + minf(speed/45,1.2) + fmod(speed,42)*.022
		engine.volume_db = -20 + minf(speed*.17,7)
		bob = 0
		return
	engine.stop()
	var speed := Vector2(g.luke.velocity.x,g.luke.velocity.z).length()
	var moving:bool = speed > .4 and g.luke.is_on_floor()
	var running := speed > 5.2
	phase += dt * (12.0 if running else 8.6) if moving else 0.0
	if int(phase/PI) != last_step:
		last_step = int(phase/PI)
		var surface := "grass" if g.luke.position.z < -180 else "asphalt"
		sound("step_%s_%s_%d" % [surface,"run" if running else "walk",last_step%3],-14)
	bob = lerpf(bob,1.0 if moving else 0.0,dt*9)
	recoil = maxf(0,recoil-dt*6)
	flash.light_energy = maxf(0,flash.light_energy-dt*95)
	var reload_angle := sin(clampf(g.reload_t/1.6,0,1)*PI)
	var target := Vector3(.238,-.306,-.362)
	if g.aiming: target = Vector3(.23,-.38,-.4)
	target += Vector3(.017*sin(phase)*bob,.012*cos(phase*2)*bob-.12*reload_angle,.065*recoil)
	target.y += .003*sin(Time.get_ticks_msec()*.002)
	position = position.lerp(target*.26,1-exp(-16*dt))
	sway = sway.lerp(Vector2.ZERO,1-exp(-10*dt))
	rotation = Vector3(.078+.14*recoil+.23*reload_angle+sway.y,.096+sway.x,.04+.65*reload_angle)

var cockpit := Node3D.new()
var hands := Node3D.new()
var needles: Array[Node3D] = []

func build_cockpit() -> void:
	cockpit.add_child(hands)
	hands.rotation.x = -.391
	for side in [-1,1]:
		var hand := hand_mesh("wheel")
		hand.position = Vector3(side*.16,.073,0)
		hand.rotation.z = side*.425
		hand.scale.x = -side
		hands.add_child(hand)
		var dial := Node3D.new()
		cockpit.add_child(dial)
		dial.position = Vector3(side*.079,.091,-.184)
		dial.rotation.x = -.26
		piece(dial,Vector3.ZERO,Vector3(.154,.154,.04),"99938a",1,.68)
		piece(dial,Vector3(0,0,.022),Vector3(.143,.143,.008),"121519",1)
		for i in 25:
			var a := lerpf(-2.28,2.28,i/24.0)
			var mark := piece(dial,Vector3(.059*sin(a),.059*cos(a),.028),Vector3(.002,.012 if i%3==0 else .006,.002),"ffc37b" if i<21 else "ef5037")
			mark.rotation.z = -a
			mark.material_override.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		var pivot := Node3D.new()
		dial.add_child(pivot)
		needles.append(pivot)
		var needle := piece(pivot,Vector3(0,.022,.031),Vector3(.003,.061,.002),"ff6031")
		needle.material_override.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		piece(dial,Vector3(0,0,.033),Vector3(.018,.018,.006),"aaa49a",1,.6)

func cockpit_tick(g, driving:bool) -> void:
	cockpit.visible = driving and g.first_person and not g.menu_open and not g.car.is_aircraft and g.car.kind != "tank"
	if not cockpit.visible: return
	var seat:Array = g.car.data.driverSeat
	cockpit.global_transform = g.car.global_transform.translated_local(Vector3(seat[0],seat[1]+.097,seat[2]-.509))
	hands.rotation.z = g.car.steer*.85
	var speed:float = g.car.kmh()
	needles[0].rotation.z = 2.28-4.56*minf(speed/300,1)
	needles[1].rotation.z = 1.7-minf(speed/75,1.3)-fmod(speed,42)*.045

func hand_mesh(pose:String) -> MeshInstance3D:
	var hand := MeshInstance3D.new()
	hand.mesh = load("res://hands/"+pose+".obj")
	var skin := ShaderMaterial.new()
	skin.shader = load("res://hands/skin.gdshader")
	skin.set_shader_parameter("driving",pose=="wheel")
	skin.set_shader_parameter("heavy",pose=="launcher")
	hand.material_override = skin
	hand.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	return hand
