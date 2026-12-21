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
# --- hunting ---
const HERDS := {
	"low": ["doe", "doe", "doe", "doe", "young", "young", "doe", "young"],
	"ridge": ["doe", "young", "young", "mature", "mature", "mature"],
	"cedar": ["trophy", "mature", "mature", "mature", "mature", "young"],
}
const MAG := 20
var deer: Array[Deer] = []
var ammo_mag := MAG
var ammo_reserve := 60
var fire_cd := 0.0
var reload_t := 0.0
var aiming := false
var carried: Dictionary = {}          # {} or {role, payout, label}
var trunk: Array = []
const TRUNK_SLOTS := 4
var harvest_hold := 0.0
var harvest_target: Deer = null
var hud_ammo: Label
var cross: Label
var tracers: Array = []
var prev_r := false
var hunt_hit_log := ""

var car: Car
enum Mode { FOOT, OPENING_IN, DRIVING, OPENING_OUT }
var mode := Mode.FOOT
var door_timer := 0.0
var hud_speed: Label
var luke_shape: CollisionShape3D
var selftest := false
var hunttest := false
var at_deer := false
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
		elif a == "--atdeer":
			at_deer = true
		elif a == "--hunttest":
			hunttest = true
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
	_deer()
	if at_deer:
		var dd := deer[deer.size() - 1]
		dd.freeze = true
		luke.position = dd.global_position + Vector3(0, 0, 5)
		yaw = 0.0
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

func _deer() -> void:
	for z in world_data["zones"]:
		var herd: Array = HERDS.get(z["id"], ["doe"])
		var n := int(round(herd.size() * 1.5))
		for i in n:
			var d := Deer.new()
			d.setup(herd[i % herd.size()], Vector2(z["x"], z["z"]), float(z["r"]))
			add_child(d)
			deer.append(d)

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
	hud_ammo = _label(layer, Vector2(1000, 600), 26)
	cross = _label(layer, Vector2(632, 346), 28)
	cross.text = "+"
	cross.visible = false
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

func _hunttest_step() -> void:
	tick += 1
	var target: Deer = null
	for d in deer:
		if d.role == "trophy":
			target = d
	match tick:
		5:
			var t := target.global_position
			luke.global_position = Vector3(t.x + 18.0, 0.0, t.z)
			luke.velocity = Vector3.ZERO
			print("TEST start cash=", cash, " deer=", deer.size(), " trophy at ", t)
		8:
			var o := luke.global_position + Vector3(0, 1.5, 0)
			var dd := (target.hit_center() - o).normalized()
			fire_ray(o, dd, 80.0)
			print("TEST shot: ", hunt_hit_log, " dead=", target.dead)
		40:
			luke.global_position = target.global_position + Vector3(2.0, 0, 0)
		42:
			Input.action_press("interact")
		160:
			print("TEST carried=", carried)
			Input.action_release("interact")
			luke.global_position = car.global_position + Vector3(3.0, 0, 0)
		165:
			Input.action_press("interact")
		167:
			Input.action_release("interact")
			print("TEST trunk=", trunk.size(), " carried empty=", carried.is_empty())
			var b := _site_by_id("butcher")
			luke.global_position = Vector3(b["x"], 0.0, b["z"])
		175:
			Input.action_press("interact")
		177:
			Input.action_release("interact")
			print("TEST cash after sale=", cash, " trunk=", trunk.size())
			get_tree().quit()

func _site_by_id(id: String) -> Dictionary:
	for s in world_data["sites"]:
		if s["id"] == id:
			return s
	return {}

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
	if hunttest:
		_hunttest_step()
	if selftest:
		_selftest_step()
	match mode:
		Mode.FOOT, Mode.OPENING_IN:
			_foot(dt)
		Mode.DRIVING, Mode.OPENING_OUT:
			luke.global_position = car.global_position
	_door_logic(dt)
	_hunt(dt)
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

func _nearest_carcass() -> Deer:
	var best: Deer = null
	var bd := 3.2
	for d in deer:
		if d.dead and not d.harvested:
			var dist := Vector2(luke.position.x - d.global_position.x, luke.position.z - d.global_position.z).length()
			if dist < bd:
				bd = dist
				best = d
	return best

func _near_car() -> bool:
	return Vector2(luke.position.x - car.global_position.x, luke.position.z - car.global_position.z).length() < 4.0

func _butcher_near() -> bool:
	return not near_site.is_empty() and near_site["id"] in ["butcher", "shop_verde"]

func _sell_all() -> void:
	var total := 0
	var count := 0
	for c in trunk:
		total += int(c["payout"])
		count += 1
	if not carried.is_empty():
		total += int(carried["payout"])
		count += 1
		carried = {}
	trunk.clear()
	if count == 0:
		say("Butcher: bring me carcasses (hunt deer in the forest zones)")
		return
	cash += total
	say("Butcher paid %s EUR for %d carcass%s" % [_fmt(total), count, "" if count == 1 else "es"])

func _load_trunk() -> void:
	if trunk.size() >= TRUNK_SLOTS:
		say("Trunk is full (%d/%d)" % [TRUNK_SLOTS, TRUNK_SLOTS])
		return
	trunk.append(carried)
	carried = {}
	say("Loaded into the trunk (%d/%d)" % [trunk.size(), TRUNK_SLOTS])

func _door_logic(dt: float) -> void:
	# harvest (hold E next to a carcass)
	harvest_target = _nearest_carcass() if mode == Mode.FOOT and carried.is_empty() else null
	if harvest_target != null and Input.is_action_pressed("interact"):
		harvest_hold += dt
		if harvest_hold >= 1.5:
			carried = {"role": harvest_target.role, "payout": harvest_target.payout(), "label": harvest_target.label()}
			harvest_target.harvested = true
			harvest_target.visible = false
			harvest_hold = 0.0
			say("Harvested a %s. Carry it to the Charger trunk or the butcher" % carried["label"])
		return
	harvest_hold = 0.0
	var pressed := Input.is_action_just_pressed("interact")
	if mode == Mode.FOOT and pressed:
		if _butcher_near():
			_sell_all()
			return
		if not carried.is_empty() and _near_car():
			_load_trunk()
			return
	if mode == Mode.FOOT and pressed and _near_door() and near_site.is_empty():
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

func _hunt(dt: float) -> void:
	for d in deer:
		d.tick(dt, luke.position)
	fire_cd = max(0.0, fire_cd - dt)
	var foot := mode == Mode.FOOT and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED
	aiming = foot and Input.is_mouse_button_pressed(MOUSE_BUTTON_RIGHT)
	cam.fov = lerp(cam.fov, 38.0 if aiming else 70.0, min(1.0, 10.0 * dt))
	cross.visible = foot
	var r_now := Input.is_physical_key_pressed(KEY_R)
	if foot and r_now and not prev_r and reload_t <= 0.0 and ammo_mag < MAG and ammo_reserve > 0:
		reload_t = 1.6
	prev_r = r_now
	if reload_t > 0.0:
		reload_t -= dt
		if reload_t <= 0.0:
			var take: int = min(MAG - ammo_mag, ammo_reserve)
			ammo_mag += take
			ammo_reserve -= take
	if foot and Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT) and fire_cd <= 0.0 and reload_t <= 0.0:
		if ammo_mag > 0:
			fire_rifle()
		else:
			fire_cd = 0.4
			say("Click - empty. Press R to reload" if ammo_reserve > 0 else "Out of ammo - buy more at a weapons store")
	if foot and (aiming or Input.is_mouse_button_pressed(MOUSE_BUTTON_LEFT)):
		luke_model.rotation.y = lerp_angle(luke_model.rotation.y, yaw + PI, min(1.0, 14.0 * dt))
	for t in tracers.duplicate():
		t["life"] -= dt
		if t["life"] <= 0.0:
			t["node"].queue_free()
			tracers.erase(t)

func fire_rifle() -> void:
	ammo_mag -= 1
	fire_cd = 1.1
	var origin := cam.global_position
	var dir := -cam.global_transform.basis.z
	# a tiny bit of spread
	dir = (dir + Vector3(randf_range(-1, 1), randf_range(-1, 1), randf_range(-1, 1)) * 0.0012).normalized()
	fire_ray(origin, dir, 80.0)

func fire_ray(origin: Vector3, dir: Vector3, vital: float) -> void:
	var space := get_world_3d().direct_space_state
	var q := PhysicsRayQueryParameters3D.create(origin, origin + dir * 400.0)
	q.exclude = [luke.get_rid(), car.get_rid()]
	var hit := space.intersect_ray(q)
	var max_t := 400.0
	if not hit.is_empty():
		max_t = origin.distance_to(hit["position"])
	var best: Deer = null
	var best_t := max_t
	for d in deer:
		if d.dead:
			continue
		var c := d.hit_center() - origin
		var t := c.dot(dir)
		if t < 0.0 or t > best_t:
			continue
		var closest := (origin + dir * t).distance_to(d.hit_center())
		if closest <= d.hit_radius():
			best = d
			best_t = t
	var end := origin + dir * best_t
	_tracer(luke.global_position + Vector3(0, 1.4, 0) + dir * 0.6, end)
	if best != null:
		var killed := best.damage(vital)
		hunt_hit_log = "hit %s killed=%s" % [best.role, killed]
		for d in deer:
			if d != best and not d.dead and d.global_position.distance_to(best.global_position) < 70.0:
				d.spook(best.global_position, 12.0)
		if killed:
			say("%s down. Hold E beside it to harvest (%d EUR)" % [best.label(), best.payout()])
		else:
			say("Wounded - it is running")
	else:
		for d in deer:
			if not d.dead and d.global_position.distance_to(end) < 50.0:
				d.spook(end, 8.0)

func _tracer(a: Vector3, b: Vector3) -> void:
	var mi := MeshInstance3D.new()
	var im := ImmediateMesh.new()
	mi.mesh = im
	im.surface_begin(Mesh.PRIMITIVE_LINES)
	im.surface_add_vertex(a)
	im.surface_add_vertex(b)
	im.surface_end()
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = Color(1.0, 0.9, 0.55)
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(mi)
	tracers.append({"node": mi, "life": 0.08})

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
	if harvest_target != null:
		hud_hint.text = "Hold E - harvest %s (%d EUR)  [%d%%]" % [harvest_target.label(), harvest_target.payout(), int(harvest_hold / 1.5 * 100.0)]
	elif not carried.is_empty() and _near_car():
		hud_hint.text = "E - load %s into the trunk" % carried["label"]
	elif near_site.is_empty():
		hud_hint.text = "E - open the Charger door" if _near_door() else ""
	else:
		hud_hint.text = "E — %s" % near_site["name"]
		if _butcher_near():
			hud_hint.text = "E - sell carcasses to the butcher"
		elif Input.is_action_just_pressed("interact") and harvest_target == null:
			say("%s (%s) — interiors and shopping come in the next iteration" % [near_site["name"], near_site["kind"]])

func _hud_update(dt: float) -> void:
	hud_cash.text = "%s EUR" % _fmt(cash)
	hud_speed.text = ("%d km/h" % int(car.kmh())) if mode == Mode.DRIVING else ""
	var ammo_txt := "Rifle  %d / %d" % [ammo_mag, ammo_reserve]
	if reload_t > 0.0:
		ammo_txt = "Reloading..."
	var load_txt := ""
	if not carried.is_empty():
		load_txt = "\nCarrying: %s" % carried["label"]
	if not trunk.is_empty():
		load_txt += "\nTrunk: %d/%d  (%s EUR)" % [trunk.size(), TRUNK_SLOTS, _fmt(_trunk_value())]
	hud_ammo.text = ammo_txt + load_txt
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

func _trunk_value() -> int:
	var v := 0
	for c in trunk:
		v += int(c["payout"])
	return v

func _fmt(n: int) -> String:
	var s := str(n)
	var out := ""
	for i in s.length():
		if i > 0 and (s.length() - i) % 3 == 0:
			out += " "
		out += s[i]
	return out
