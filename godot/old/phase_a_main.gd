extends Node3D
# Phase A: ground, one car, 50 000 EUR, door must open before Luke can get in.

const START_CASH := 50000

var cash := START_CASH
var door_pivot: Node3D
var door_open := false      # true only once the door has finished opening
var door_target := 0.0
var in_car := false
var luke: CharacterBody3D
var cam: Camera3D
var hud: Label
var hint: Label

func _ready() -> void:
	var driver := RenderingServer.get_current_rendering_driver_name()
	var shown := "Metal" if driver == "metal" else ("Vulkan" if driver == "vulkan" else driver)
	print("Rendering driver: %s" % shown)
	_build_world()
	_build_hud(shown)
	if "--selftest" in OS.get_cmdline_user_args():
		_selftest()

func _mat(c: Color, metal := 0.0, rough := 0.5) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.metallic = metal
	m.roughness = rough
	return m

func _box(parent: Node, size: Vector3, pos: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size
	mi.mesh = b
	mi.position = pos
	mi.material_override = mat
	parent.add_child(mi)
	return mi

func _build_world() -> void:
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_SKY
	e.sky = Sky.new()
	e.sky.sky_material = ProceduralSkyMaterial.new()
	e.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.environment = e
	add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-50, -30, 0)
	sun.shadow_enabled = true
	add_child(sun)

	_box(self, Vector3(60, 0.2, 60), Vector3(0, -0.1, 0), _mat(Color(0.28, 0.4, 0.25), 0, 0.9))

	# Car, facing +X, driver side toward +Z.
	var car := Node3D.new()
	car.name = "Car"
	add_child(car)
	var paint := _mat(Color(0.7, 0.05, 0.05), 0.6, 0.25)
	_box(car, Vector3(4.2, 0.6, 1.8), Vector3(0, 0.6, 0), paint)
	_box(car, Vector3(2.0, 0.55, 1.6), Vector3(-0.2, 1.15, 0), _mat(Color(0.15, 0.2, 0.25), 0.1, 0.1))
	for x in [-1.3, 1.3]:
		for z in [-0.95, 0.95]:
			var w := MeshInstance3D.new()
			var cyl := CylinderMesh.new()
			cyl.top_radius = 0.38
			cyl.bottom_radius = 0.38
			cyl.height = 0.25
			w.mesh = cyl
			w.rotation_degrees = Vector3(90, 0, 0)
			w.position = Vector3(x, 0.38, z)
			w.material_override = _mat(Color(0.05, 0.05, 0.05), 0, 0.8)
			car.add_child(w)
	# Driver door: hinge at front edge of door, on +Z side.
	door_pivot = Node3D.new()
	door_pivot.position = Vector3(0.6, 0.65, 0.92)
	car.add_child(door_pivot)
	_box(door_pivot, Vector3(1.2, 0.6, 0.06), Vector3(-0.6, 0, 0), paint)

	luke = CharacterBody3D.new()
	luke.position = Vector3(0.0, 0.0, 3.0)
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.height = 1.8
	cs.shape = cap
	cs.position.y = 0.9
	luke.add_child(cs)
	var body := MeshInstance3D.new()
	var cm := CapsuleMesh.new()
	cm.height = 1.8
	body.mesh = cm
	body.position.y = 0.9
	body.material_override = _mat(Color(0.9, 0.8, 0.2))
	luke.add_child(body)
	add_child(luke)

	cam = Camera3D.new()
	cam.position = Vector3(-3, 6, 9)
	add_child(cam)
	cam.look_at(Vector3(0, 0.5, 0))

func _build_hud(driver: String) -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	hud = Label.new()
	hud.position = Vector2(20, 14)
	hud.add_theme_font_size_override("font_size", 36)
	layer.add_child(hud)
	hint = Label.new()
	hint.position = Vector2(20, 680)
	hint.add_theme_font_size_override("font_size", 20)
	layer.add_child(hint)
	var d := Label.new()
	d.position = Vector2(20, 60)
	d.text = "Driver: " + driver
	layer.add_child(d)
	_refresh_hud()

func _refresh_hud() -> void:
	hud.text = "%s EUR" % _fmt(cash)
	if in_car:
		hint.text = "Luke is in the car."
	elif door_open:
		hint.text = "[E] Get in"
	else:
		hint.text = "[E] Open door (WASD to walk)"

func _fmt(n: int) -> String:
	var s := str(n)
	return s.substr(0, s.length() - 3) + " " + s.substr(s.length() - 3) if s.length() > 3 else s

func _near_door() -> bool:
	return luke.global_position.distance_to(door_pivot.global_position) < 3.0

func interact() -> void:
	if in_car:
		return
	if not _near_door():
		return
	if not door_open and door_target == 0.0:
		door_target = -75.0  # swing outward
		print("Door opening")
	elif door_open:
		in_car = true
		luke.visible = false
		luke.global_position = Vector3(0, 0.5, 0)
		print("Luke is in the car")
		_refresh_hud()
	# door still swinging: nothing happens

func _process(delta: float) -> void:
	var cur := door_pivot.rotation_degrees.y
	var nxt := move_toward(cur, door_target, 160.0 * delta)
	door_pivot.rotation_degrees.y = nxt
	if not door_open and door_target != 0.0 and is_equal_approx(nxt, door_target):
		door_open = true
		print("Door open")
		_refresh_hud()

func _physics_process(_delta: float) -> void:
	if in_car:
		return
	var v := Vector3(Input.get_axis("ui_left", "ui_right"), 0, Input.get_axis("ui_up", "ui_down"))
	if Input.is_key_pressed(KEY_A): v.x -= 1
	if Input.is_key_pressed(KEY_D): v.x += 1
	if Input.is_key_pressed(KEY_W): v.z -= 1
	if Input.is_key_pressed(KEY_S): v.z += 1
	luke.velocity = v.limit_length(1.0) * 4.0
	luke.move_and_slide()

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("interact"):
		interact()
		_refresh_hud()

func _selftest() -> void:
	await get_tree().process_frame
	interact()
	print("selftest: press 1 (door closed) -> door_open=%s in_car=%s" % [door_open, in_car])
	interact()  # during swing: must do nothing
	print("selftest: press 2 (door swinging) -> in_car=%s" % in_car)
	await get_tree().create_timer(1.0).timeout
	print("selftest: door_open=%s in_car=%s" % [door_open, in_car])
	interact()
	print("selftest: press 3 (door open) -> in_car=%s" % in_car)
	get_tree().quit()
