extends Node3D
# Luke — Costa Lucena (Godot port). Iteration 1: the real city, Luke on foot, 50 000 EUR.

const START_CASH := 50000
const WALK := 4.0
const RUN := 8.0

var world_data: Dictionary
var cash := START_CASH
var luke: CharacterBody3D
var luke_model: Node3D
var cam_pivot: Node3D
var cam: Camera3D
var yaw := 0.0
var pitch := -0.25
var cam_dist := 5.5
var cam_dist_override := 0.0
var hud_cash: Label
var hud_place: Label
var hud_hint: Label
var toast: Label
var toast_t := 0.0
var near_site: Dictionary = {}
var car: Car
enum Mode { FOOT, OPENING_IN, DRIVING, OPENING_OUT }
var mode := Mode.FOOT
var door_timer := 0.0
var hud_speed: Label
var luke_shape: CollisionShape3D
var selftest := false
var tick := 0
var last_mouse_ms := 0
var shot_path := ""
var start_override := Vector3.INF
var yaw_override := 1e9
var frames := 0

func _ready() -> void:
	var driver := RenderingServer.get_current_rendering_driver_name()
	print("Rendering driver: %s" % ("Metal" if driver == "metal" else driver))
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--shot="):
			shot_path = a.substr(7)
		elif a.begins_with("--at="):
			var p := a.substr(5).split(",")
			start_override = Vector3(float(p[0]), 0.1, float(p[1]))
		elif a == "--selftest":
			selftest = true
		elif a.begins_with("--pitch="):
			pitch = float(a.substr(8))
		elif a.begins_with("--dist="):
			cam_dist = float(a.substr(7))
		elif a.begins_with("--yaw="):
			yaw_override = float(a.substr(6))
	world_data = JSON.parse_string(FileAccess.get_file_as_string("res://world/world.json"))
	_environment()
	_city()
	_colliders()
	_luke()
	_car()
	_hud(driver)
	if shot_path == "":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _environment() -> void:
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var sm := ProceduralSkyMaterial.new()
	sm.sky_top_color = Color(0.25, 0.46, 0.78)
	sm.sky_horizon_color = Color(0.7, 0.8, 0.9)
	sm.ground_horizon_color = Color(0.45, 0.52, 0.4)
	sm.ground_bottom_color = Color(0.3, 0.38, 0.28)
	sky.sky_material = sm
	e.sky = sky
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.72, 0.72, 0.74)
	e.ambient_light_energy = 0.8
	e.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	e.ssao_enabled = true
	e.glow_enabled = true
	e.fog_enabled = true
	e.fog_light_color = Color(0.72, 0.8, 0.88)
	e.fog_density = 0.0009
	env.environment = e
	add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-48, -35, 0)
	sun.light_energy = 1.3
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 220.0
	add_child(sun)

func _city() -> void:
	var packed: PackedScene = load("res://world/costa_lucena.glb")
	var city := packed.instantiate()
	city.name = "Costa Lucena"
	for n in city.find_children("*", "MeshInstance3D", true, false):
		var mi := n as MeshInstance3D
		var huge := mi.get_aabb().size.x > 600.0 and mi.get_aabb().size.y < 1.0
		for i in mi.mesh.get_surface_count():
			if huge:
				var gm := mi.mesh.surface_get_material(i)
				if gm is StandardMaterial3D:
					var g2 := gm.duplicate() as StandardMaterial3D
					g2.cull_mode = BaseMaterial3D.CULL_DISABLED
					mi.mesh.surface_set_material(i, g2)
			var arrays := mi.mesh.surface_get_arrays(i)
			if arrays[Mesh.ARRAY_COLOR] != null:
				var m := mi.mesh.surface_get_material(i)
				if m is StandardMaterial3D:
					var mm := m.duplicate() as StandardMaterial3D
					mm.vertex_color_use_as_albedo = true
					mi.mesh.surface_set_material(i, mm)
	for hn in OS.get_environment("HIDE").split(",", false):
		var f := city.find_child(hn, true, false)
		if f:
			f.visible = false
	add_child(city)

func _colliders() -> void:
	var body := StaticBody3D.new()
	body.name = "Colliders"
	add_child(body)
	for r in world_data["rects"]:
		var w: float = r[1] - r[0]
		var d: float = r[3] - r[2]
		var h: float = max(r[4], 2.0)
		var cs := CollisionShape3D.new()
		var s := BoxShape3D.new()
		s.size = Vector3(w, h, d)
		cs.shape = s
		cs.position = Vector3((r[0] + r[1]) / 2.0, h / 2.0, (r[2] + r[3]) / 2.0)
		body.add_child(cs)
	for c in world_data["circles"]:
		var cs := CollisionShape3D.new()
		var s := CylinderShape3D.new()
		s.radius = c[2]
		s.height = max(c[3], 2.0)
		cs.shape = s
		cs.position = Vector3(c[0], s.height / 2.0, c[1])
		body.add_child(cs)
	var ground := CollisionShape3D.new()
	var gs := BoxShape3D.new()
	gs.size = Vector3(3000, 1, 2400)
	ground.shape = gs
	ground.position = Vector3(0, -0.5, 150)
	body.add_child(ground)

func _mat(c: Color, rough := 0.6) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	return m

func _luke() -> void:
	luke = CharacterBody3D.new()
	luke.name = "Luke"
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.32
	cap.height = 1.75
	cs.shape = cap
	cs.position.y = 0.875
	luke.add_child(cs)
	luke_shape = cs
	luke_model = Node3D.new()
	luke.add_child(luke_model)
	var skin := _mat(Color(0.82, 0.62, 0.48))
	var shirt := _mat(Color(0.12, 0.12, 0.14))
	var jeans := _mat(Color(0.18, 0.24, 0.38))
	_part(luke_model, CapsuleMesh.new(), Vector3(0.0, 1.15, 0), Vector3(0.5, 0.62, 0.3), shirt)
	_part(luke_model, SphereMesh.new(), Vector3(0, 1.62, 0), Vector3(0.24, 0.26, 0.24), skin)
	_part(luke_model, CapsuleMesh.new(), Vector3(-0.12, 0.45, 0), Vector3(0.17, 0.9, 0.17), jeans)
	_part(luke_model, CapsuleMesh.new(), Vector3(0.12, 0.45, 0), Vector3(0.17, 0.9, 0.17), jeans)
	_part(luke_model, CapsuleMesh.new(), Vector3(-0.32, 1.18, 0), Vector3(0.14, 0.6, 0.14), shirt)
	_part(luke_model, CapsuleMesh.new(), Vector3(0.32, 1.18, 0), Vector3(0.14, 0.6, 0.14), shirt)
	var g: Dictionary = world_data["garage"]["start"]
	luke.position = Vector3(g["x"], 0.1, g["z"])
	if start_override != Vector3.INF:
		luke.position = start_override
	add_child(luke)
	yaw = PI if yaw_override > 1e8 else yaw_override
	cam_pivot = Node3D.new()
	add_child(cam_pivot)
	cam = Camera3D.new()
	cam.fov = 70
	cam.far = 2500
	cam.current = true
	cam_pivot.add_child(cam)
	_update_camera(0.0)

func _car() -> void:
	car = Car.new()
	car.name = "Charger"
	car.setup("charger")
	var bay: Dictionary = world_data["garage"]["bay"]
	car.position = Vector3(bay["x"], 0.02, bay["z"])
	car.rotation.y = bay["yaw"]
	add_child(car)

func _part(parent: Node, mesh: Mesh, pos: Vector3, scale: Vector3, mat: Material) -> void:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.position = pos
	mi.scale = scale
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	parent.add_child(mi)

func _hud(driver: String) -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	hud_cash = _label(layer, Vector2(20, 16), 28)
	hud_place = _label(layer, Vector2(20, 54), 18)
	hud_speed = _label(layer, Vector2(1100, 640), 34)
	hud_hint = _label(layer, Vector2(0, 640), 22)
	hud_hint.size = Vector2(1280, 40)
	hud_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast = _label(layer, Vector2(0, 90), 24)
	toast.size = Vector2(1280, 40)
	toast.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var info := _label(layer, Vector2(20, 690), 14)
	info.text = "GPU: %s   WASD move · Shift run · Space jump · mouse look · E interact · Esc release mouse" % ("Metal" if driver == "metal" else driver.capitalize())
	info.modulate = Color(1, 1, 1, 0.7)

func _label(parent: Node, pos: Vector2, size: int) -> Label:
	var l := Label.new()
	l.position = pos
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", Color.WHITE)
	l.add_theme_color_override("font_outline_color", Color.BLACK)
	l.add_theme_constant_override("outline_size", 6)
	parent.add_child(l)
	return l

func say(t: String) -> void:
	toast.text = t
	toast_t = 3.0

func _unhandled_input(ev: InputEvent) -> void:
	if ev is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		last_mouse_ms = Time.get_ticks_msec()
		yaw -= ev.relative.x * 0.0028
		pitch = clamp(pitch - ev.relative.y * 0.0028, -1.2, 0.5)
	elif ev is InputEventKey and ev.pressed and ev.keycode == KEY_ESCAPE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif ev is InputEventMouseButton and ev.pressed:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _selftest_step() -> void:
	tick += 1
	if tick > 80 and tick < 700 and tick % 30 == 0:
		print("T ", tick, " pos=", car.global_position, " vel=", snappedf(car.kmh(), 1), " y=", snappedf(car.global_position.y, 0.01))
	match tick:
		5:
			luke.global_position = car.door_exit_point()
			print("TEST near door: ", _near_door(), " door_open=", car.door_open)
		10:
			Input.action_press("interact")
		12:
			Input.action_release("interact")
		30:
			print("TEST mode while door opening: ", mode, " luke visible=", luke.visible, " door=", snappedf(car.door_open, 0.01))
		80:
			print("TEST mode after door open: ", mode, " luke visible=", luke.visible, " door=", snappedf(car.door_open, 0.01))
			Input.action_press("move_forward")
		330:
			print("TEST driving: kmh=", int(car.kmh()), " pos=", car.global_position)
			Input.action_press("move_left")
		420:
			Input.action_release("move_left")
			Input.action_release("move_forward")
			Input.action_press("move_back")
		480:
			Input.action_release("move_back")
		620:
			print("TEST braked: kmh=", int(car.kmh()), " mode=", mode)
			Input.action_release("move_back")
			Input.action_press("interact")
		622:
			Input.action_release("interact")
		700:
			print("TEST exited: mode=", mode, " luke visible=", luke.visible, " near car=", _near_door())
			get_tree().quit()

func _physics_process(dt: float) -> void:
	if selftest:
		_selftest_step()
	match mode:
		Mode.FOOT, Mode.OPENING_IN:
			_foot(dt)
		Mode.DRIVING, Mode.OPENING_OUT:
			luke.global_position = car.global_position
	_door_logic(dt)
	_update_camera(dt)
	_site_logic()
	_hud_update(dt)

func _foot(dt: float) -> void:
	var dir := Input.get_vector("move_left", "move_right", "move_forward", "move_back") if mode == Mode.FOOT else Vector2.ZERO
	var fwd := Vector3(-sin(yaw), 0, -cos(yaw))
	var right := Vector3(cos(yaw), 0, -sin(yaw))
	var wish := (right * dir.x + fwd * -dir.y)
	var speed := RUN if Input.is_action_pressed("sprint") else WALK
	luke.velocity.x = wish.x * speed
	luke.velocity.z = wish.z * speed
	if luke.is_on_floor():
		luke.velocity.y = 0.0
		if Input.is_action_just_pressed("jump") and mode == Mode.FOOT:
			luke.velocity.y = 4.6
	else:
		luke.velocity.y -= 12.0 * dt
	luke.move_and_slide()
	if luke.position.y < 0.0:
		luke.position.y = 0.0
		luke.velocity.y = 0.0
	if wish.length() > 0.1:
		luke_model.rotation.y = lerp_angle(luke_model.rotation.y, atan2(-wish.x, -wish.z) + PI, 12.0 * dt)
		luke_model.position.y = abs(sin(Time.get_ticks_msec() * 0.012 * (speed / WALK))) * 0.04

func _near_door() -> bool:
	return Vector2(luke.position.x - car.door_point().x, luke.position.z - car.door_point().z).length() < 2.4

func _door_logic(dt: float) -> void:
	if mode == Mode.FOOT and Input.is_action_just_pressed("interact") and _near_door() and near_site.is_empty():
		mode = Mode.OPENING_IN
		car.door_target = 1.0
		say("Opening the door...")
	elif mode == Mode.OPENING_IN and car.door_open >= 1.0:
		# only now can Luke get in
		mode = Mode.DRIVING
		luke.visible = false
		luke_shape.disabled = true
		car.driven = true
		car.door_target = 0.0
		cam_dist = 8.5
		say("Luke is in the car. E to get out")
	elif mode == Mode.DRIVING and Input.is_action_just_pressed("interact") and car.kmh() < 8.0:
		mode = Mode.OPENING_OUT
		car.driven = false
		car.door_target = 1.0
	elif mode == Mode.OPENING_OUT and car.door_open >= 1.0:
		mode = Mode.FOOT
		luke.global_position = car.door_exit_point()
		luke.visible = true
		luke_shape.disabled = false
		cam_dist = 5.5
		car.door_target = 0.0
	elif mode == Mode.DRIVING and Input.is_action_just_pressed("interact"):
		say("Slow down before you get out")

func _update_camera(dt: float) -> void:
	if car != null and (mode == Mode.DRIVING or mode == Mode.OPENING_OUT):
		if Time.get_ticks_msec() - last_mouse_ms > 1500:
			yaw = lerp_angle(yaw, car.rotation.y, min(1.0, 2.6 * dt))
			pitch = lerp(pitch, -0.2, min(1.0, 2.0 * dt))
		cam_pivot.position = car.position + Vector3(0, 1.4, 0)
	else:
		cam_pivot.position = luke.position + Vector3(0, 1.5, 0)
	cam_pivot.rotation = Vector3(pitch, yaw, 0)
	var from := cam_pivot.position
	var to := cam_pivot.global_transform * Vector3(0.0, 0.0, cam_dist)
	var q := PhysicsRayQueryParameters3D.create(from, to)
	q.exclude = [luke.get_rid()] if car == null else [luke.get_rid(), car.get_rid()]
	var hit := get_world_3d().direct_space_state.intersect_ray(q)
	var d := cam_dist
	if not hit.is_empty():
		d = max(0.6, from.distance_to(hit["position"]) - 0.3)
	cam.position = Vector3(0.0, 0.0, d)

func _site_logic() -> void:
	near_site = {}
	if mode != Mode.FOOT:
		hud_hint.text = "E - get out" if (mode == Mode.DRIVING and car.kmh() < 8.0) else ""
		return
	var best := 1e9
	for s in world_data["sites"]:
		var d := Vector2(luke.position.x - s["x"], luke.position.z - s["z"]).length()
		if d < max(float(s["r"]), 7.0) and d < best:
			best = d
			near_site = s
	if near_site.is_empty():
		hud_hint.text = "E - open the Charger door" if _near_door() else ""
	else:
		hud_hint.text = "E — %s" % near_site["name"]
		if Input.is_action_just_pressed("interact"):
			say("%s (%s) — interiors and shopping come in the next iteration" % [near_site["name"], near_site["kind"]])

func _hud_update(dt: float) -> void:
	hud_cash.text = "%s EUR" % _fmt(cash)
	hud_speed.text = ("%d km/h" % int(car.kmh())) if mode == Mode.DRIVING else ""
	var zone := ""
	for z in world_data["zones"]:
		if Vector2(luke.position.x - z["x"], luke.position.z - z["z"]).length() < z["r"]:
			zone = "  ·  hunt zone: %s" % z["name"]
	hud_place.text = "Costa Lucena%s" % zone
	if toast_t > 0.0:
		toast_t -= dt
		if toast_t <= 0.0:
			toast.text = ""
	frames += 1
	if shot_path != "" and frames == 90:
		get_viewport().get_texture().get_image().save_png(shot_path)
		get_tree().quit()

func _fmt(n: int) -> String:
	var s := str(n)
	var out := ""
	for i in s.length():
		if i > 0 and (s.length() - i) % 3 == 0:
			out += " "
		out += s[i]
	return out
