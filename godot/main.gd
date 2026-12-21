extends Node3D
# Luke — Costa Lucena (Godot port). Iteration 1: the real city, Luke on foot, 50 000 EUR.

const START_CASH := 50000
const WALK := 4.0
const RUN := 8.0

var world_data: Dictionary
var cash := START_CASH
var jobs := preload("res://jobs.gd").new()
var luke: CharacterBody3D
var luke_model: Node3D
var cam_pivot: Node3D
var cam: Camera3D
var yaw := 0.0
var pitch := -0.045
var first_person := true
var preview_aim := false
var view := preload("res://perspective.gd").new()
var sight := preload("res://sight.gd").new()
var previous_heading := 0.0
var landing := 0.0
var jump_buffer := 0.0
var ground_grace := 0.0
var airport: Airport = null
var towns: Towns = null
var peds: Peds = null
var gun := "rifle"
var cam_dist := 5.5
var cam_dist_override := 0.0
var hud_layer: CanvasLayer
var hud_cash: Label
var hud_place: Label
var hud_hint: Label
var toast: Label
var toast_t := 0.0
var near_site: Dictionary = {}
# --- economy / shops / garage ---
var gdata: Dictionary
var menu: GameMenu
var menu_open := false
var menu_orbit := false
var perf: Dictionary = {}              # slot -> part id
var paint_id := "black"
var bandages := 0
var items: Dictionary = {}             # misc owned items
var weapons_owned: Array = ["rifle"]
var ammo_marksman := 0
var weapon := 1
var rockets := 0
var rocket_cd := 0.0
var projectiles: Array = []
var blasts: Array = []
var boost_t := 0.0
var orbit_a := 0.0
var save_path := "user://save.json"
var remote: Node

func mouse_active() -> bool:
	return remote != null or Input.mouse_mode == Input.MOUSE_MODE_CAPTURED

func button_down(button:int) -> bool:
	return remote.buttons.has(button) if remote != null else Input.is_mouse_button_pressed(button)


# --- hunting ---
const HERDS := {
	"low": ["doe", "doe", "doe", "doe", "young", "young", "doe", "young"],
	"ridge": ["doe", "young", "young", "mature", "mature", "mature"],
	"cedar": ["trophy", "mature", "mature", "mature", "mature", "young"],
}
const MAG := 20
const GUN_KEYS := {KEY_3: "scout", KEY_4: "heavy", KEY_5: "shotgun", KEY_6: "pistol"}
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

var car: Car          # vehicle being driven / targeted
var charger: Car
var traffic: Array[Car] = []
var heat := 0
var heat_t := 0.0
var hud_heat: Label
var police: Police
var health := 100.0
var hud_health: Label
var dead_t := 0.0
enum Mode { FOOT, OPENING_IN, DRIVING, OPENING_OUT }
var mode := Mode.FOOT
var door_timer := 0.0
var hud_speed: Label
var luke_shape: CollisionShape3D
var selftest := false
var hunttest := false
var shoptest := false
var traffictest := false
var policetest := false
var boomtest := false
var newtest := false
var t_start: Array = []
var debug_menu := ""
var at_deer := false
var tick := 0
var shake := 0.0
var last_mouse_ms := 0
var shot_path := ""
var start_override := Vector3.INF
var yaw_override := 1e9
var frames := 0

func _ready() -> void:
	if "--lan" in OS.get_cmdline_user_args() and OS.has_environment("LUCENA_KEY"):
		save_path = "user://lan-save.json"
		remote = preload("res://remote_play.gd").new()
		add_child(remote)
	var driver := RenderingServer.get_current_rendering_driver_name()
	print("Rendering driver: %s" % ("Metal" if driver == "metal" else driver))
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--shot="):
			shot_path = a.substr(7)
		elif a.begins_with("--at="):
			var p := a.substr(5).split(",")
			start_override = Vector3(float(p[0]), 0.1, float(p[1]))
		elif a == "--scope-preview":
			preview_aim = true
		elif a == "--atdeer":
			at_deer = true
		elif a.begins_with("--menu="):
			debug_menu = a.substr(7)
		elif a == "--newtest":
			newtest = true
		elif a == "--boomtest":
			boomtest = true
		elif a == "--policetest":
			policetest = true
		elif a == "--traffictest":
			traffictest = true
		elif a == "--shoptest":
			shoptest = true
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
	gdata = JSON.parse_string(FileAccess.get_file_as_string("res://world/data.json"))
	for mk in Marque.SPECS:
		var ms: Dictionary = Marque.SPECS[mk]
		gdata["dealers"].append({"id": mk, "dealer": "lux", "label": ms["label"], "price": ms["price"], "role": ms["role"]})
	_environment()
	_city()
	var shop := preload("res://workshop.gd").new()
	shop.position = Vector3(-200,0,300)
	add_child(shop)
	_colliders()
	_luke()
	_car()
	police = Police.new()
	police.g = self
	add_child(police)
	_deer()
	if at_deer:
		var dd := deer[deer.size() - 1]
		dd.freeze = true
		luke.position = dd.global_position + Vector3(0, 0, 5)
		yaw = 0.0
	_hud(driver)
	menu = GameMenu.new()
	hud_layer.add_child(menu)
	_load_game()
	_apply_car()
	if debug_menu == "jobs": _menu("Costa Lucena   /   Jobs",jobs.board)
	if debug_menu == "order": jobs.select("doe")
	if debug_menu == "garage":
		paint_id = "red"
		_apply_car()
		_open_site(_site_by_id("garage"))
	elif debug_menu == "shop":
		_open_site(_site_by_id("shop_port"))
	if remote == null and shot_path == "":
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _environment() -> void:
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var sm := PanoramaSkyMaterial.new()
	sm.panorama = load("res://world/kloofendal.hdr")
	sm.energy_multiplier = .62
	sky.sky_material = sm
	e.sky = sky
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.72, 0.72, 0.74)
	e.ambient_light_energy = 0.8
	e.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	e.ssao_enabled = true
	e.ssao_radius = 1.5
	e.ssao_intensity = 2.3
	e.adjustment_enabled = true
	e.adjustment_contrast = 1.055
	e.adjustment_saturation = .97
	e.glow_intensity = .45
	e.glow_enabled = true
	e.fog_enabled = true
	e.fog_sky_affect = .08
	e.fog_light_color = Color(0.72, 0.8, 0.88)
	e.fog_density = 0.00065
	env.environment = e
	add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-27, -48, 0)
	sun.light_color = Color("ffdfa9")
	sun.light_angular_distance = 1.2
	sun.light_energy = 2.15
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
	var streets := preload("res://detail/streets.gd").new()
	add_child(streets)
	streets.build(city,world_data)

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
	gs.size = Vector3(7000, 1, 5600)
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
	yaw = -2.27 if yaw_override > 1e8 else yaw_override
	cam_pivot = Node3D.new()
	add_child(cam_pivot)
	cam = Camera3D.new()
	cam.fov = 66
	cam.near = .018
	cam.add_child(view)
	add_child(view.cockpit)
	view.build_cockpit()
	cam.far = 2500
	cam.current = true
	cam_pivot.add_child(cam)
	_update_camera(0.0)

func _car() -> void:
	charger = Car.new()
	charger.name = "Charger"
	charger.setup("charger")
	var bay: Dictionary = world_data["garage"]["bay"]
	charger.position = Vector3(bay["x"], 0.29, bay["z"])
	charger.rotation.y = bay["yaw"]
	add_child(charger)
	car = charger
	Car.all_roads = world_data["roads"]
	_spawn_traffic(16)
	airport = Airport.new()
	add_child(airport)
	airport.build(self)
	towns = Towns.new()
	add_child(towns)
	towns.build(self)
	peds = Peds.new()
	add_child(peds)
	peds.build(self)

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

func _hud(_driver: String) -> void:
	var layer := CanvasLayer.new()
	add_child(layer)
	hud_layer = layer
	layer.add_child(jobs)
	jobs.setup(self)
	layer.add_child(sight)
	sight.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	sight.mouse_filter = Control.MOUSE_FILTER_IGNORE
	sight.hide()
	hud_cash = _label(layer, Vector2(30, 30), 22)
	hud_place = _label(layer, Vector2(30, 59), 15)
	hud_speed = _label(layer, Vector2(1100, 640), 34)
	hud_health = _label(layer, Vector2(30, 650), 17)
	hud_heat = _label(layer, Vector2(1050, 16), 30)
	hud_heat.add_theme_color_override("font_color", Color(1.0, 0.85, 0.2))
	hud_ammo = _label(layer, Vector2(945, 625), 19)
	cross = _label(layer, Vector2(632, 346), 28)
	cross.text = "·"
	cross.position = Vector2(620,338)
	cross.size = Vector2(40,40)
	cross.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	cross.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	hud_ammo.size.x = 300
	hud_ammo.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	hud_place.modulate = Color("ffe4ac")
	cross.visible = false
	hud_hint = _label(layer, Vector2(0, 640), 22)
	hud_hint.size = Vector2(1280, 40)
	hud_hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast = _label(layer, Vector2(0, 90), 24)
	toast.size = Vector2(1280, 40)
	toast.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
func _label(parent: Node, pos: Vector2, size: int) -> Label:
	var l := Label.new()
	l.position = pos
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", Color.WHITE)
	l.add_theme_color_override("font_outline_color", Color.BLACK)
	l.add_theme_constant_override("outline_size", 3)
	parent.add_child(l)
	return l

func say(t: String) -> void:
	toast.text = t
	toast_t = 3.0

func _unhandled_input(ev: InputEvent) -> void:
	if menu_open: return
	if ev is InputEventKey and ev.pressed and not ev.echo and ev.keycode==KEY_J:
		if dead_t>0 or mode not in [Mode.FOOT,Mode.DRIVING]: return
		if mode==Mode.DRIVING and car.kmh()>3:
			say("Stop to open the job board")
			return
		_menu("Costa Lucena   /   Jobs",jobs.board)
		return
	if ev is InputEventKey and ev.pressed and not ev.echo and ev.keycode == KEY_V:
		first_person = not first_person
		return
	if ev is InputEventMouseMotion and mouse_active():
		last_mouse_ms = Time.get_ticks_msec()
		var sens := .0013 if aiming else .0026
		view.sway = (ev.relative*.001).limit_length(.035)
		yaw -= ev.relative.x * sens
		pitch = clamp(pitch - ev.relative.y * sens, -1.38, 1.22)
	elif ev is InputEventKey and ev.pressed and ev.keycode == KEY_ESCAPE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif remote == null and ev is InputEventMouseButton and ev.pressed:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED

func _t_enter(c: Car) -> void:
	car = c
	luke.global_position = c.door_point()
	mode = Mode.OPENING_IN
	c.door_target = 1.0

func _t_leave() -> void:
	car.driven = false
	mode = Mode.FOOT
	luke.visible = true
	luke_shape.disabled = false
	car = charger
	Input.action_release("move_forward")
	Input.action_release("move_back")

func _newtest_step() -> void:
	tick += 1
	var ap: Array = airport.aircraft
	if tick == 3:
		for mk in Marque.SPECS:
			var tc := Car.new()
			tc.setup(mk)
			print("TEST marque ", mk, " wheels=", tc.spins.size(), " paint=", tc.paint_mats.size(), " kw=", tc.kw, " top=", int(tc.top_ms * 3.6))
			tc.free()
		print("TEST towns roads=", Car.all_roads.size(), " cars=", traffic.size(), " aircraft=", ap.size(), " tanks=", airport.tanks.size(), " peds=", peds.list.size())
		cash = 300000
		for row in _dealer_rows()["rows"]:
			if str(row["text"]).begins_with("Nox"):
				row["act"].call()
		print("TEST dealer cash=", cash, " owned=", owned_cars, " traffic=", traffic.size())
		var p0: Dictionary = peds.list[0]
		var pn: Node3D = p0["node"]
		luke.global_position = pn.global_position + Vector3(8, 0.1, 0)
		var o := pn.global_position + Vector3(8, 1.15, 0)
		fire_ray(o, (pn.global_position + Vector3(0, 1.15, 0) - o).normalized(), 80.0)
		print("TEST ped dead=", p0["dead"], " heat=", heat, " killed=", peds.killed)
		weapons_owned.append("shotgun")
		_set_gun("shotgun")
		ammo_mag = 8
		cam.global_position = luke.global_position + Vector3(0, 1.5, 0)
		fire_rifle()
		print("TEST shotgun mag=", ammo_mag, " cd=", fire_cd, " gun=", gun)
		var hel: Aircraft = ap[4]
		_explode(hel.global_position + Vector3(0, 1, 0), 9.0)
	if tick == 100:
		var hel: Aircraft = ap[4]
		print("TEST heli rocket blast: wrecked=", hel.wrecked, " pilot dead=", hel.driver_dead)
		_t_enter(airport.tanks[0])
	if tick == 100 + 90:
		print("TEST tank enter: mode=", mode, " driven=", car.driven, " heat=", heat, " kind=", car.kind)
		Input.action_press("move_forward")
		prev_pos_test = car.global_position
	if tick == 100 + 90 + 180:
		Input.action_release("move_forward")
		print("TEST tank drove ", int(car.global_position.distance_to(prev_pos_test)), " m")
		cam.global_position = car.global_position + Vector3(0, 3, 0)
		fire_cannon(car as Tank)
		print("TEST tank fired cd=", (car as Tank).cannon_cd, " heat=", heat)
		_t_leave()
	if tick == 400:
		var a0: Aircraft = ap[0]
		var okp := _shoot_car(a0, a0.to_global(Vector3(0, float(a0.cfg["r"]) * 1.5, -float(a0.cfg["len"]) / 2.0 + 1.0)))
		print("TEST parked pilot shot=", okp, " dead=", a0.driver_dead, " burning=", a0.burning)
	if tick == 400 + 600:
		var a0: Aircraft = ap[0]
		print("TEST parked airliner wrecked=", a0.wrecked)
		_t_enter(ap[2])
	if tick == 1000 + 120:
		var a: Aircraft = car as Aircraft
		print("TEST plane enter: mode=", mode, " driven=", a.driven, " pilot out=", a.driver == null)
	if tick > 1120 and tick < 1120 + 5800 and car is Aircraft and car.driven:
		var a: Aircraft = car as Aircraft
		match fly_phase:
			0:
				a.thr = 1.0
				if a.speed_a > float(a.cfg["rot"]):
					Input.action_press("move_back")
				if a.global_position.y > 100.0:
					fly_phase = 1
			1:
				Input.action_release("move_back")
				if a.pitch_a > 0.02:
					Input.action_press("move_forward")
				else:
					Input.action_release("move_forward")
					fly_phase = 2
			2:
				a.thr = 0.3
				if a.pitch_a > -0.1:
					Input.action_press("move_forward")
				else:
					Input.action_release("move_forward")
					fly_phase = 3
			3:
				if a.global_position.y < 14.0 and a.pitch_a < 0.04:
					Input.action_press("move_back")
				elif a.global_position.y < 14.0:
					Input.action_release("move_back")
					a.thr = 0.0
				if a.on_ground:
					print("TEST landed speed=", int(a.speed_a), " wrecked=", a.wrecked)
					fly_phase = 4
			4:
				a.thr = 0.0
				Input.action_release("move_back")
				if a.speed_a < 3.0:
					print("TEST rolled out at x=", int(a.global_position.x))
					tick = 1120 + 5800 - 1
		if tick % 300 == 0:
			print("TEST fly t=", tick, " spd=", int(a.speed_a), " alt=", int(a.global_position.y), " ground=", a.on_ground, " pitch=", snappedf(a.pitch_a, 0.01), " x=", int(a.global_position.x))
		if a.wrecked:
			print("TEST plane crashed at tick ", tick)
			get_tree().quit()
	if tick == 1120 + 5800:
		var a: Aircraft = car as Aircraft
		print("TEST flight end alt=", int(a.global_position.y), " ground=", a.on_ground, " wrecked=", a.wrecked)
		Input.action_release("move_back")
		a.driven = false
		var o: Aircraft = ap[9]
		o.driven = false
		var okc := _shoot_car(o, o.to_global(Vector3(0, float(o.cfg["r"]) * 1.5, -float(o.cfg["len"]) / 2.0 + 1.0)))
		print("TEST airborne pilot shot=", okc, " alt=", int(o.global_position.y), " crashing=", o.crashing)
	if tick == 1120 + 5800 + 1500:
		var o: Aircraft = ap[9]
		print("TEST orbiter wrecked=", o.wrecked, " alt=", int(o.global_position.y))
		get_tree().quit()

var prev_pos_test := Vector3.ZERO
var fly_phase := 0

func _boomtest_step() -> void:
	tick += 1
	if tick == 3:
		luke.global_position = Vector3(1000, 0, 1000)
		weapons_owned.append("rocket")
		rockets = 50
	if tick == 10:
		var c0: Car = traffic[0]
		var ok := _shoot_car(c0, c0.to_global(Vector3(0, 0.8, -float(c0.data["length"]) / 2.0 + 0.8)))
		print("TEST engine shot ok=", ok, " burning=", c0.burning)
	if tick == 10 + 11 * 60:
		print("TEST after 11s: wrecked=", traffic[0].wrecked, " heat=", heat)
		# rocket vs a car
		var c1: Car = traffic[2]
		luke.global_position = c1.global_position + Vector3(0, 0, 25)
		var o := luke.global_position + Vector3(0, 1.5, 0)
		var dir := (c1.global_position + Vector3(0, 1.0, 0) - o).normalized()
		cam.global_position = o
		cam.look_at(c1.global_position + Vector3(0, 1.0, 0))
		weapon = 2
		fire_rocket()
	if tick == 10 + 11 * 60 + 90:
		var c1: Car = traffic[2]
		print("TEST rocket: car burning/wrecked=", c1.burning, "/", c1.wrecked, " driver_dead=", c1.driver_dead, " rockets=", rockets, " hp=", int(health))
		get_tree().quit()

func _policetest_step() -> void:
	tick += 1
	if tick == 5:
		luke.global_position = Vector3(-150, 0.1, 200)
		_raise_heat(3, "test")
	if tick % 120 == 0 and tick < 1500:
		print("T ", tick, " cars=", police.cars.size(), " helis=", police.helis.size(), " officers=", police.officers.size(), " health=", int(health), " cash=", cash, " heat=", heat, " dist=", police.cars.map(func(c): return int(c.global_position.distance_to(luke.global_position))))
	if tick == 1500:
		print("TEST end cash=", cash, " heat=", heat, " health=", int(health))
		get_tree().quit()

func _traffictest_step() -> void:
	tick += 1
	if tick == 3:
		luke.global_position = Vector3(1000, 0, 1000)
		for c in traffic:
			t_start.append(c.global_position)
	if tick == 600:
		var moved := 0
		for i in traffic.size():
			if traffic[i].global_position.distance_to(t_start[i]) > 20.0:
				moved += 1
		print("TEST traffic cars=", traffic.size(), " moved>20m=", moved, " speeds=", traffic.map(func(c): return int(c.kmh())))
		# shoot a driver
		var c0: Car = traffic[0]
		var o := c0.global_position + Vector3(6, 1.3, 0)
		luke.global_position = o + Vector3(0, -1.3, 0)
		var ok := _shoot_car(c0, c0.global_position + Vector3(0, 1.2, 0))
		print("TEST driver shot=", ok, " dead=", c0.driver_dead, " heat=", heat)
	if tick == 640:
		var c1: Car = traffic[1]
		luke.global_position = c1.door_exit_point()
		car = c1
		print("TEST near door=", _near_door(), " target=", car.name)
		Input.action_press("interact")
	if tick == 642:
		Input.action_release("interact")
	if tick == 760:
		print("TEST mode=", mode, " car=", car.name, " ai=", car.ai, " stolen=", car.stolen, " heat=", heat, " fleeing=", fleeing.size())
		get_tree().quit()

func _shoptest_step() -> void:
	tick += 1
	if tick == 5:
		var sp0 := _spec()
		print("TEST base spec ", sp0, " car kw=", car.kw, " cdA=", snappedf(car.cdA, 0.01))
		for p in gdata["perf"]:
			if p["id"] == "stage1":
				perf["forced"] = "stage1"
		paint_id = "red"
		_apply_car()
		var sp1 := _spec()
		print("TEST stage1 spec ", sp1, " car kw=", car.kw, " top=", snappedf(car.top_ms * 3.6, 1.0), " paint mats=", car.paint_mats.size())
		cash -= 4500
		_menu("t", _garage_rows)
		print("TEST garage rows=", menu.list.get_child_count(), " footer=", menu.foot_l.text)
		menu.close_menu()
		_save_game()
		var f := FileAccess.get_file_as_string(save_path)
		print("TEST save ", f.substr(0, 90))
		var site: Dictionary = _site_by_id("coffee_port")
		_menu("c", _coffee_rows.bind(false))
		print("TEST coffee rows=", menu.list.get_child_count())
		menu.close_menu()
		_menu("m", _military_rows)
		print("TEST military rows=", menu.list.get_child_count())
		menu.close_menu()
		get_tree().quit()

func _hunttest_step() -> void:
	tick += 1
	var target: Deer = null
	for d in deer:
		if d.role == "trophy":
			target = d
	match tick:
		5:
			var t := target.global_position
			# Test through the actual eye camera from an unobstructed position.
			target.freeze = true
			for i in 32:
				var pos := t + Vector3.RIGHT.rotated(Vector3.UP, TAU*i/32.0)*18.0
				var ray := PhysicsRayQueryParameters3D.create(pos+Vector3.UP*1.66,target.hit_center())
				if get_world_3d().direct_space_state.intersect_ray(ray).is_empty():
					luke.global_position = pos
					break
			luke.velocity = Vector3.ZERO
			print("TEST start cash=", cash, " deer=", deer.size(), " trophy at ", t)
		8:
			cam.look_at(target.hit_center())
			fire_rifle()
			cam.rotation = Vector3.ZERO
			print("TEST shot: ", hunt_hit_log, " dead=", target.dead)
		40:
			luke.global_position = target.global_position + Vector3(2.0, 0, 0)
		42:
			Input.action_press("interact")
		160:
			print("TEST carried=", carried)
			Input.action_release("interact")
			luke.global_position = charger.global_position + Vector3(3.0, 0, 0)
		165:
			Input.action_press("interact")
		167:
			Input.action_release("interact")
			print("TEST trunk=", trunk.size(), " carried empty=", carried.is_empty())
			var b := _site_by_id("butcher")
			charger.position = Vector3(53,0,-195)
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
	if menu_open:
		_menu_frame(dt)
		return
	boost_t = max(0.0, boost_t - dt)
	if boomtest:
		_boomtest_step()
	if newtest:
		_newtest_step()
	if policetest:
		_policetest_step()
	if traffictest:
		_traffictest_step()
	if shoptest:
		_shoptest_step()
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
	_people_tick(dt)
	if peds != null:
		peds.tick(dt)
	police.tick(dt)
	_health_tick(dt)
	_update_camera(dt)
	_site_logic()
	jobs.tick(dt)
	_hud_update(dt)

func _foot(dt: float) -> void:
	var dir := Input.get_vector("move_left", "move_right", "move_forward", "move_back") if mode == Mode.FOOT else Vector2.ZERO
	var fwd := Vector3(-sin(yaw), 0, -cos(yaw))
	var right := Vector3(cos(yaw), 0, -sin(yaw))
	var wish := (right * dir.x + fwd * -dir.y)
	var speed := (RUN + (1.5 if boost_t > 0.0 else 0.0)) if Input.is_action_pressed("sprint") else WALK
	var grounded := luke.is_on_floor()
	var planar := Vector2(luke.velocity.x,luke.velocity.z)
	var accel := 26.0 if wish.length_squared()>.01 else 33.0
	if aiming: speed = minf(speed,2.4)
	if not carried.is_empty(): speed = minf(speed,2.8)
	if Input.is_physical_key_pressed(KEY_CTRL): speed = minf(speed,1.55)
	if grounded:
		ground_grace = .09
		planar = planar.move_toward(Vector2(wish.x,wish.z)*speed,accel*dt)
	elif wish.length_squared()>.01:
		planar = planar.move_toward(Vector2(wish.x,wish.z)*speed,4.5*dt)
	luke.velocity.x = planar.x
	luke.velocity.z = planar.y
	if Input.is_action_just_pressed("jump") and mode == Mode.FOOT: jump_buffer = .11
	if jump_buffer > 0 and ground_grace > 0 and mode == Mode.FOOT:
		luke.velocity.y = 4.65
		ground_grace = 0
		jump_buffer = 0
	else:
		luke.velocity.y -= 12.0*dt
	ground_grace = maxf(0,ground_grace-dt)
	jump_buffer = maxf(0,jump_buffer-dt)
	var fall_speed := -luke.velocity.y
	luke.move_and_slide()
	landing = move_toward(landing,0,dt*.47)
	if not grounded and luke.is_on_floor() and fall_speed>2.5:
		landing = minf(.1,fall_speed*.014)
		view.sound("step_asphalt_run_1",-10)
	if luke.position.y < 0.0:
		luke.position.y = 0.0
		luke.velocity.y = 0.0
	if wish.length() > 0.1:
		luke_model.rotation.y = lerp_angle(luke_model.rotation.y, atan2(-wish.x, -wish.z) + PI, 12.0 * dt)
		luke_model.position.y = abs(sin(Time.get_ticks_msec() * 0.012 * (speed / WALK))) * 0.04

func _all_cars() -> Array:
	var l: Array = [charger]
	l.append_array(traffic)
	if airport != null:
		l.append_array(airport.aircraft)
		l.append_array(airport.tanks)
	return l

func _near_door() -> bool:
	if mode == Mode.FOOT:
		var best: Car = null
		var bd := 2.6
		for c in _all_cars():
			var dd := Vector2(luke.position.x - c.door_point().x, luke.position.z - c.door_point().z).length()
			if dd < bd:
				bd = dd
				best = c
		if best != null:
			car = best
			return true
		car = charger
		return false
	return Vector2(luke.position.x - car.door_point().x, luke.position.z - car.door_point().z).length() < 2.6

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
	return Vector2(luke.position.x - charger.global_position.x, luke.position.z - charger.global_position.z).length() < 4.0

func _butcher_near() -> bool:
	return not near_site.is_empty() and near_site["id"] in ["butcher", "shop_verde"]

func _sell_all() -> void:
	var cargo := []
	var nearby := jobs.pos(charger).distance_to(jobs.pos(luke))<=24
	if nearby:
		cargo.append_array(trunk)
		trunk.clear()
	if not carried.is_empty():
		cargo.append(carried)
		carried = {}
	if cargo.is_empty():
		say("Park the Charger within 24 m to sell its cargo" if trunk else "No cargo. Press J for hunting orders.")
		return
	var extra := jobs.sale_bonus(cargo)
	var total := extra
	for item in cargo: total += int(item.payout)
	cash += total
	_save_game()
	say("Butcher paid %s EUR%s" % [_fmt(total),"   ·   Includes %d EUR order bonus" % extra if extra else ""])

func _load_trunk() -> void:
	if trunk.size() >= TRUNK_SLOTS:
		say("Trunk is full (%d/%d)" % [TRUNK_SLOTS, TRUNK_SLOTS])
		return
	trunk.append(carried)
	carried = {}
	_save_game()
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
		if not carried.is_empty():
			say("Load your cargo into the Charger first")
			return
		mode = Mode.OPENING_IN
		view.sound("latch")
		car.door_target = 1.0
		if car.ai or car.driver != null:
			say("Opening the door...")
		else:
			say("Opening the door...")
	elif mode == Mode.OPENING_IN and car.door_open >= 1.0:
		# only now can Luke get in
		mode = Mode.DRIVING
		luke.visible = false
		luke_shape.disabled = true
		if car.ai or car.driver != null:
			_pull_out_driver(car)
			if car.kind == "tank" or car.kind == "jet":
				_raise_heat(3, "Military vehicle stolen")
		car.driven = true
		previous_heading = car.rotation.y
		yaw = previous_heading
		pitch = -.085
		view.sound("latch")
		car.door_target = 0.0
		cam_dist = car.chase_dist
		toast.text = ""
	elif mode == Mode.DRIVING and Input.is_action_just_pressed("interact") and car.kmh() < 8.0:
		mode = Mode.OPENING_OUT
		view.sound("latch")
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
		if d.harvested:
			d.return_t -= dt
			if d.return_t <= 0 and d.global_position.distance_to(luke.position)>110:
				d.repopulate()
			continue
		d.tick(dt, luke.position,luke_speed(),mode==Mode.DRIVING)
	fire_cd = max(0.0, fire_cd - dt)
	rocket_cd = max(0.0, rocket_cd - dt)
	if Input.is_physical_key_pressed(KEY_1):
		weapon = 1
		_set_gun("rifle")
	for kc in GUN_KEYS:
		if Input.is_physical_key_pressed(kc) and GUN_KEYS[kc] in weapons_owned:
			weapon = 1
			_set_gun(GUN_KEYS[kc])
	if Input.is_physical_key_pressed(KEY_2) and "rocket" in weapons_owned:
		weapon = 2
	_projectiles_tick(dt)
	var foot := mode == Mode.FOOT and carried.is_empty() and mouse_active()
	aiming = (foot and button_down(MOUSE_BUTTON_RIGHT)) or (preview_aim and shot_path != "")
	cam.fov = lerp(cam.fov, 34.0 if aiming else 66.0, min(1.0, 10.0 * dt))
	sight.visible = first_person and aiming and weapon == 1
	cross.visible = foot and not sight.visible
	var r_now := Input.is_physical_key_pressed(KEY_R)
	if foot and r_now and not prev_r and reload_t <= 0.0 and gun != "heavy" and ammo_mag < _gun_mag() and ammo_reserve > 0:
		reload_t = 1.6
		view.sound("bolt")
	prev_r = r_now
	if reload_t > 0.0:
		reload_t -= dt
		if reload_t <= 0.0:
			var take: int = min(_gun_mag() - ammo_mag, ammo_reserve)
			ammo_mag += take
			ammo_reserve -= take
	if mode == Mode.DRIVING and car is Tank:
		var tk := car as Tank
		tk.aim_turret(yaw, dt)
		if mouse_active() and button_down(MOUSE_BUTTON_LEFT) and tk.cannon_cd <= 0.0:
			fire_cannon(tk)
	if foot and weapon == 2 and button_down(MOUSE_BUTTON_LEFT) and rocket_cd <= 0.0:
		if rockets > 0:
			fire_rocket()
		else:
			rocket_cd = 0.5
			say("No rockets left")
	elif foot and weapon == 1 and button_down(MOUSE_BUTTON_LEFT) and fire_cd <= 0.0 and reload_t <= 0.0:
		if (ammo_marksman > 0) if gun == "heavy" else (ammo_mag > 0):
			fire_rifle()
		else:
			fire_cd = 0.4
			say("Click - empty. Press R to reload" if ammo_reserve > 0 else "Out of ammo - buy more at a weapons store")
	if foot and (aiming or button_down(MOUSE_BUTTON_LEFT)):
		luke_model.rotation.y = lerp_angle(luke_model.rotation.y, yaw + PI, min(1.0, 14.0 * dt))
	for t in tracers.duplicate():
		t["life"] -= dt
		if t["life"] <= 0.0:
			t["node"].queue_free()
			tracers.erase(t)

func _gun_stats() -> Dictionary:
	return gdata["weapons"][gun]

func _gun_mag() -> int:
	return int(_gun_stats()["mag"])

func _set_gun(id: String) -> void:
	if gun == id:
		return
	gun = id
	ammo_mag = mini(ammo_mag, _gun_mag())
	reload_t = 0.0
	say(String(_gun_stats()["name"]))

func fire_rifle() -> void:
	var st := _gun_stats()
	view.fire()
	if gun == "heavy":
		ammo_marksman -= 1
	else:
		ammo_mag -= 1
	fire_cd = float(st["cycle"])
	var origin := cam.global_position
	var base := -cam.global_transform.basis.z
	var spread: float = float(st["spread"])
	for i in int(st["pellets"]):
		var dir := (base + Vector3(randf_range(-1, 1), randf_range(-1, 1), randf_range(-1, 1)) * spread).normalized()
		fire_ray(origin, dir, float(st["vital"]) if int(st["pellets"]) == 1 else float(st["vital"]) * 0.45)
	if float(st["noise"]) > 0.0:
		view.sound("blast", -14.0)

func fire_ray(origin: Vector3, dir: Vector3, vital: float) -> void:
	var space := get_world_3d().direct_space_state
	var q := PhysicsRayQueryParameters3D.create(origin, origin + dir * 400.0)
	q.exclude = [luke.get_rid(), car.get_rid()]
	var hit := space.intersect_ray(q)
	var car_hit: Car = null
	if not hit.is_empty() and hit["collider"] is Car:
		car_hit = hit["collider"]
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
	var ped_hit: Dictionary = {}
	if peds != null:
		peds.alarm(luke.global_position, 60.0)
		ped_hit = peds.ray(origin, dir, best_t)
		if not ped_hit.is_empty():
			best = null
			best_t = ped_hit["t"]
			car_hit = null
	var end := origin + dir * best_t
	if not ped_hit.is_empty():
		peds.die(ped_hit["p"], end, "Pedestrian shot")
	if best == null and car_hit != null:
		if _shoot_car(car_hit, hit["position"]):
			say("Driver shot")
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
	var driving := car != null and (mode == Mode.DRIVING or mode == Mode.OPENING_OUT)
	view.tick(self,dt,driving)
	view.cockpit_tick(self,driving)
	luke_model.visible = not first_person
	if first_person:
		cam.position = Vector3.ZERO
		if driving:
			yaw += angle_difference(previous_heading,car.rotation.y)
			previous_heading = car.rotation.y
			if Time.get_ticks_msec() - last_mouse_ms > 1250:
				yaw = lerp_angle(yaw,car.rotation.y,1-exp(-4*dt))
				pitch = lerpf(pitch,-.085,1-exp(-4*dt))
			var seat: Array = car.data["driverSeat"]
			cam_pivot.position = car.to_global(Vector3(seat[0],seat[1]+.395,seat[2]-.06))
		else:
			var stride := .017*cos(view.phase*2)*view.bob
			cam_pivot.position = luke.position + Vector3(0,1.66+stride-landing,0)
		shake = maxf(0,shake-dt*1.5)
		if driving: shake = maxf(shake,minf(.68,car.impact*.028))
		cam_pivot.rotation = Vector3(pitch+shake*.014*sin(frames*3.1),yaw,.003*sin(view.phase)*view.bob)
		if driving:
			cam_pivot.rotation.x += car.pitch_load*.56
			cam_pivot.rotation.z = car.roll_load*.55
		return
	if car != null and (mode == Mode.DRIVING or mode == Mode.OPENING_OUT):
		if Time.get_ticks_msec() - last_mouse_ms > 1500:
			yaw = lerp_angle(yaw, car.rotation.y, min(1.0, 2.6 * dt))
			pitch = lerp(pitch, -0.2, min(1.0, 2.0 * dt))
		cam_pivot.position = car.position + Vector3(0, 1.4, 0)
	else:
		cam_pivot.position = luke.position + Vector3(0, 1.5, 0)
	cam_pivot.rotation = Vector3(pitch, yaw, 0)
	shake = max(0.0, shake - dt * 1.5)
	if shake > 0.0:
		cam_pivot.position += Vector3(randf_range(-1, 1), randf_range(-1, 1), 0) * shake * 0.25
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
		hud_hint.text = ("E - open the Charger door" if car==charger else "E - take the car") if _near_door() else ""
	else:
		hud_hint.text = "E — %s" % near_site["name"]
		if _butcher_near():
			hud_hint.text = "E - sell carcasses to the butcher"
		elif Input.is_action_just_pressed("interact") and harvest_target == null:
			_open_site(near_site)

func _hud_update(dt: float) -> void:
	hud_cash.text = "%s EUR" % _fmt(cash)
	if mode == Mode.DRIVING and car.is_aircraft:
		var ac := car as Aircraft
		hud_speed.text = "%d km/h  ALT %d m  THR %d%%" % [int(ac.speed_a * 3.6), int(ac.global_position.y), int(ac.thr * 100.0)]
	else:
		hud_speed.text = ("%d km/h" % int(car.kmh())) if mode == Mode.DRIVING else ""
	var ammo_txt := "%s  %d / %d" % [_gun_stats()["name"], ammo_mag, ammo_reserve]
	if gun == "heavy":
		ammo_txt = "Heavy rifle  %d marksman rounds" % ammo_marksman
	if weapon == 2:
		ammo_txt = "Rocket launcher  %d rockets" % rockets
	if reload_t > 0.0:
		ammo_txt = "Reloading..."
	var load_txt := ""
	if not carried.is_empty():
		load_txt = "\nCarrying: %s" % carried["label"]
	if not trunk.is_empty():
		load_txt += "\nTrunk: %d/%d  (%s EUR)" % [trunk.size(), TRUNK_SLOTS, _fmt(_trunk_value())]
	hud_ammo.text = ("" if mode == Mode.DRIVING else ammo_txt) + load_txt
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


# ------------------------------------------------------------------ economy, shops, garage, save

func _price(n: int) -> String:
	return "%s EUR" % _fmt(n)

func _spend(n: int) -> bool:
	if cash < n:
		say("Not enough cash (%s EUR needed)" % _fmt(n))
		return false
	cash -= n
	_save_game()
	return true

func _open_site(site: Dictionary) -> void:
	match str(site["kind"]):
		"garage":
			if Vector2(luke.position.x - charger.position.x, luke.position.z - charger.position.z).length() > 14.0:
				say("Bring the Charger to the garage bay first")
				return
			_menu("%s" % site["name"], _garage_rows, true)
		"coffee":
			_menu(site["name"], _coffee_rows.bind(false))
		"school":
			_menu(site["name"] + " - cafeteria", _coffee_rows.bind(true))
		"shop":
			_menu(site["name"], _shop_rows)
		"military":
			_menu(site["name"], _military_rows)
		"dealer":
			_menu(site["name"], _dealer_rows)
		"butcher":
			_sell_all()
		_:
			say("%s" % site["name"])

func _menu(title: String, builder: Callable, orbit := false) -> void:
	menu_open = true
	menu_orbit = orbit
	luke.velocity = Vector3.ZERO
	Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	menu.open_menu(title, builder, _menu_closed)

func _menu_closed() -> void:
	menu_open = false
	menu_orbit = false
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED if remote == null and shot_path == "" else Input.MOUSE_MODE_VISIBLE
	_save_game()

func _menu_frame(dt: float) -> void:
	jobs.hide()
	view.hide()
	view.cockpit.hide()
	sight.hide()
	cross.hide()
	if menu_orbit:
		orbit_a += dt * 0.5
		cam_pivot.position = charger.position + Vector3(0, 0.9, 0)
		cam_pivot.rotation = Vector3(-0.18, orbit_a, 0)
		cam.position = Vector3(0, 0, 8.0)
	_hud_update(dt)
	if Input.is_key_pressed(KEY_ESCAPE):
		menu.close_menu()

func _coffee_rows(cafeteria: bool) -> Dictionary:
	var rows: Array = []
	var list: Array = [gdata["cafeteria"]] if cafeteria else gdata["coffee"]
	for c in list:
		rows.append({"text": "%s   %s   - %s" % [c["label"], _price(int(c["price"])), c["note"]], "disabled": cash < int(c["price"]),
			"act": func() -> void:
				if _spend(int(c["price"])):
					boost_t = 90.0
					say("%s: sprint boost for 90 s" % c["label"])})
	return {"rows": rows, "footer": "Cash: %s" % _price(cash)}

func _shop_rows() -> Dictionary:
	var rows: Array = []
	for it in gdata["shop"]:
		var owned := ""
		if it["id"] == "bandage":
			owned = "  (have %d)" % bandages
		elif items.has(it["id"]):
			owned = "  (owned)"
		rows.append({"text": "%s   %s%s   - %s" % [it["label"], _price(int(it["price"])), owned, it["note"]],
			"disabled": cash < int(it["price"]) or (it["id"] != "bandage" and items.has(it["id"])),
			"act": func() -> void:
				if _spend(int(it["price"])):
					if it["id"] == "bandage":
						bandages = min(5, bandages + 1)
					else:
						items[it["id"]] = true
					say("Bought %s" % it["label"])})
	return {"rows": rows, "footer": "Cash: %s" % _price(cash)}

func _military_rows() -> Dictionary:
	var rows: Array = []
	var rl := {"id": "rocket", "label": "Rocket launcher + 50 rockets", "price": 6500, "note": "Kills a person, destroys a car, helicopter or plane. Press 2 to equip"}
	var rl_row := {"text": "%s   %s%s   - %s" % [rl["label"], _price(rl["price"]), "  (owned)" if "rocket" in weapons_owned else "", rl["note"]],
		"disabled": cash < 6500 or "rocket" in weapons_owned,
		"act": func() -> void:
			if _spend(6500):
				weapons_owned.append("rocket")
				rockets += 50
				say("Rocket launcher bought - press 2 to equip")}
	rows.append(rl_row)
	rows.append({"text": "Rockets x10   600 EUR", "disabled": cash < 600 or "rocket" not in weapons_owned,
		"act": func() -> void:
			if _spend(600):
				rockets += 10})
	for it in gdata["military"]:
		var id: String = it["id"]
		var owned := id in weapons_owned or items.has(id)
		var is_wep := id in ["scout", "heavy", "shotgun", "pistol"]
		rows.append({"text": "%s   %s%s   - %s" % [it["label"], _price(int(it["price"])), "  (owned)" if owned and id not in ["ammo_h", "ammo_m"] else "", it["note"]],
			"disabled": cash < int(it["price"]) or (owned and id not in ["ammo_h", "ammo_m"]),
			"act": func() -> void:
				if not _spend(int(it["price"])):
					return
				match id:
					"ammo_h":
						ammo_reserve += 20
					"ammo_m":
						ammo_marksman += 10
					_:
						if is_wep:
							weapons_owned.append(id)
						else:
							items[id] = true
				say("Bought %s" % it["label"])})
	return {"rows": rows, "footer": "Cash: %s   Hunting ammo: %d   (keys: 1 rifle, 2 rockets, 3 scout, 4 heavy, 5 shotgun, 6 pistol)" % [_price(cash), ammo_reserve]}

func _dealer_rows() -> Dictionary:
	var rows: Array = []
	for d in gdata["dealers"]:
		var id: String = d["id"]
		var price := int(d["price"])
		rows.append({"text": "%s   %s   - %s" % [d["label"], _price(price), d["role"]], "disabled": cash < price,
			"act": func() -> void:
				if _spend(price):
					_deliver_car(id)
					owned_cars.append(id)
					say("%s delivered to your garage forecourt" % id.capitalize())})
	return {"rows": rows, "footer": "Purchases are delivered to your garage. Cash: %s" % _price(cash)}

func _deliver_car(k: String) -> void:
	var gs: Dictionary = world_data["garage"]["start"]
	var c := Car.new()
	c.name = "Owned%d" % owned_cars.size()
	c.setup(k)
	var n := owned_cars.size()
	c.position = Vector3(float(gs["x"]) + 6.0 + 5.0 * (n % 4), 0.1, float(gs["z"]) + 8.0 + 6.0 * (n / 4))
	c.rotation.y = PI
	add_child(c)
	traffic.append(c)

func _spec() -> Dictionary:
	var kwv := 520.0
	var mass := 1760.0
	var grip := 0.62
	var brake := 42.0
	var top := 286.0
	var gearbox := false
	for slot in perf:
		for p in gdata["perf"]:
			if p["id"] == perf[slot]:
				kwv += float(p.get("kw", 0.0))
				mass += float(p.get("kg", 0.0))
				grip += float(p.get("grip", 0.0))
				brake += float(p.get("brake", 0.0))
				if p["id"] == "race_gearbox":
					gearbox = true
					top += float(p.get("top", 0.0))
	if not gearbox:
		top = 286.0 + (kwv - 520.0) / 10.0 * 0.4
	return {"kw": kwv, "mass": mass, "grip": min(0.95, grip), "brake": brake, "top": top}

func _apply_car() -> void:
	var sp := _spec()
	charger.set_spec(sp["kw"], sp["mass"], sp["top"] / 3.6, sp["grip"], sp["brake"])
	for pc in gdata["paint"]:
		if pc["id"] == paint_id:
			charger.set_paint(Color.hex((int(pc["hex"]) << 8) | 0xff))

func _garage_rows() -> Dictionary:
	var rows: Array = []
	var sp := _spec()
	rows.append({"header": "Performance"})
	var last_slot := ""
	for p in gdata["perf"]:
		var slot: String = p["slot"]
		if slot != last_slot:
			rows.append({"header": "   " + str(p["slotLabel"])})
			last_slot = slot
		var installed: bool = perf.get(slot, "") == p["id"]
		rows.append({"text": "%s   %s%s   - %s" % [p["label"], _price(int(p["price"])), "  [installed]" if installed else "", p["note"]],
			"disabled": installed or cash < int(p["price"]),
			"act": func() -> void:
				if _spend(int(p["price"])):
					perf[slot] = p["id"]
					_apply_car()
					say("Installed %s" % p["label"])})
	rows.append({"header": "Paint"})
	for pc in gdata["paint"]:
		var is_cur: bool = paint_id == pc["id"]
		rows.append({"text": "%s   %s%s" % [pc["label"], _price(400), "  [current]" if is_cur else ""],
			"disabled": is_cur or cash < 400,
			"act": func() -> void:
				if _spend(400):
					paint_id = pc["id"]
					_apply_car()})
	var zero_100: float = 3.69 * 520.0 / sp["kw"] * sp["mass"] / 1760.0
	return {"rows": rows, "footer": "Cash: %s   |   %d kW   %d kg   grip %.2f   100-0 %d m   top %d km/h   0-100 ~%.1f s" % [_price(cash), int(sp["kw"]), int(sp["mass"]), sp["grip"], int(sp["brake"]), int(sp["top"]), zero_100]}

func _save_game() -> void:
	if shot_path != "" or selftest or hunttest or boomtest or newtest or shoptest or policetest or traffictest: return
	var d := {"best":jobs.best,"orders":jobs.completed,"order":jobs.job if jobs.job in jobs.roles else "", "cash": cash, "trunk": trunk, "ammo_mag": ammo_mag, "ammo_reserve": ammo_reserve, "ammo_marksman": ammo_marksman,
		"owned": owned_cars, "rockets": rockets, "perf": perf, "paint": paint_id, "bandages": bandages, "items": items, "weapons": weapons_owned}
	var f := FileAccess.open(save_path, FileAccess.WRITE)
	if f:
		f.store_string(JSON.stringify(d))

func _load_game() -> void:
	if shot_path != "" or selftest or hunttest or not FileAccess.file_exists(save_path):
		return
	var d = JSON.parse_string(FileAccess.get_file_as_string(save_path))
	if typeof(d) != TYPE_DICTIONARY:
		return
	jobs.best = float(d.get("best",0))
	jobs.completed = int(d.get("orders",0))
	if d.get("order","") in jobs.roles: jobs.job = d.order
	cash = int(d.get("cash", cash))
	trunk = d.get("trunk", [])
	ammo_mag = int(d.get("ammo_mag", ammo_mag))
	ammo_reserve = int(d.get("ammo_reserve", ammo_reserve))
	ammo_marksman = int(d.get("ammo_marksman", 0))
	perf = d.get("perf", {})
	paint_id = d.get("paint", "black")
	bandages = int(d.get("bandages", 0))
	items = d.get("items", {})
	weapons_owned = d.get("weapons", ["rifle"])
	rockets = int(d.get("rockets", 0))
	for k in d.get("owned", []):
		_deliver_car(str(k))
		owned_cars.append(str(k))


# ------------------------------------------------------------------ traffic, people, theft, heat

const TRAFFIC_KINDS := ["hatch", "sedan", "sport", "pickup", "kestrel", "lumen", "arden", "nox"]
var owned_cars: Array = []

func _make_human(shirt_c: Color, seated := false) -> Node3D:
	var h := Node3D.new()
	var skin := _mat(Color(0.82, 0.62, 0.48))
	var shirt := _mat(shirt_c)
	var jeans := _mat(Color(0.2, 0.22, 0.3))
	_part(h, CapsuleMesh.new(), Vector3(0, 1.15, 0), Vector3(0.5, 0.62, 0.3), shirt)
	_part(h, SphereMesh.new(), Vector3(0, 1.62, 0), Vector3(0.24, 0.26, 0.24), skin)
	if not seated:
		_part(h, CapsuleMesh.new(), Vector3(-0.12, 0.45, 0), Vector3(0.17, 0.9, 0.17), jeans)
		_part(h, CapsuleMesh.new(), Vector3(0.12, 0.45, 0), Vector3(0.17, 0.9, 0.17), jeans)
	_part(h, CapsuleMesh.new(), Vector3(-0.32, 1.18, 0), Vector3(0.14, 0.6, 0.14), shirt)
	_part(h, CapsuleMesh.new(), Vector3(0.32, 1.18, 0), Vector3(0.14, 0.6, 0.14), shirt)
	return h

func _spawn_traffic(n: int) -> void:
	var roads: Array = []
	for r in world_data["roads"]:
		if r["axis"] == "x" and float(r["at"]) > -450 and float(r["at"]) < 450:
			roads.append(r)
		elif r["axis"] == "z" and float(r["at"]) > -100 and float(r["at"]) < 500:
			roads.append(r)
	var rng := RandomNumberGenerator.new()
	rng.seed = 12345
	for i in n:
		var r: Dictionary = roads[rng.randi() % roads.size()]
		var c := Car.new()
		var k: String = TRAFFIC_KINDS[rng.randi() % TRAFFIC_KINDS.size()]
		c.name = "Traffic%d" % i
		c.setup(k)
		c.ai = true
		c.road = r
		c.road_dir = 1.0 if rng.randf() < 0.5 else -1.0
		c.ai_speed = rng.randf_range(10.0, 15.0)
		var along := rng.randf_range(max(float(r["from"]), -400.0) + 20.0, min(float(r["to"]), 420.0) - 20.0)
		if r["axis"] == "x":
			var x: float = float(r["at"]) + (c.lane if c.road_dir < 0.0 else -c.lane)
			c.position = Vector3(x, 0.0, along)
			c.rotation.y = 0.0 if c.road_dir < 0.0 else PI
		else:
			var z: float = float(r["at"]) + (c.lane if c.road_dir > 0.0 else -c.lane)
			c.position = Vector3(along, 0.0, z)
			c.rotation.y = -PI / 2.0 if c.road_dir > 0.0 else PI / 2.0
		# keep clear of the garage bay
		if c.position.distance_to(charger.position) < 25.0:
			c.position.z -= 60.0
		add_child(c)
		var d := _make_human(Color.from_hsv(rng.randf(), 0.5, 0.7), true)
		var seat: Array = c.data["driverSeat"]
		d.position = Vector3(seat[0], seat[1] - 0.75, seat[2])
		c.add_child(d)
		c.driver = d
		traffic.append(c)

func _pull_out_driver(c: Car) -> void:
	c.ai = false
	c.stolen = true
	if c.driver != null:
		var d := c.driver
		var gp := d.global_position
		c.remove_child(d)
		add_child(d)
		d.global_position = c.door_exit_point()
		d.rotation = Vector3.ZERO
		d.scale = Vector3.ONE * 1.0
		d.position.y = 0.0
		if c.driver_dead:
			d.rotation.x = -PI / 2.0
			d.position.y = 0.25
		else:
			fleeing.append({"node": d, "t": 0.0, "dir": Vector3(randf_range(-1, 1), 0, randf_range(-1, 1)).normalized()})
		c.driver = null
	_raise_heat(1, "Car theft")

var fleeing: Array = []

func _raise_heat(level: int, why: String) -> void:
	if level > heat:
		heat = min(5, level)
		say("Wanted level %d: %s" % [heat, why])
	heat_t = 60.0

func _people_tick(dt: float) -> void:
	for f in fleeing.duplicate():
		f["t"] += dt
		var n: Node3D = f["node"]
		n.global_position += f["dir"] * 4.5 * dt
		n.rotation.y = atan2(-f["dir"].x, -f["dir"].z)
		if f["t"] > 12.0:
			n.queue_free()
			fleeing.erase(f)
	if heat > 0:
		heat_t -= dt
		if heat_t <= 0.0:
			heat = 0
			say("You lost the police")
	hud_heat.text = "".join(["★".repeat(heat), "☆".repeat(5 - heat)]) if heat > 0 else ""

func _shoot_car(c: Car, hit_pos: Vector3) -> bool:
	# a hit at cabin height kills the driver
	if c.wrecked:
		return false
	if c.kind == "charger" and false:
		return false
	var local := c.to_local(hit_pos)
	if c.is_aircraft:
		var ac := c as Aircraft
		if c.driver != null and not c.driver_dead and ac.hit_cockpit(local):
			_blood(hit_pos)
			ac.kill_pilot()
			c.driver.rotation.x = -0.9
			say("Pilot shot - the aircraft is going down" if not ac.on_ground else "Pilot shot")
			_raise_heat(5, "Pilot shot")
			return true
		if local.y < ac.cfg["r"] * 2.2 and absf(local.z) < float(ac.cfg["len"]) * 0.35 and not ac.burning:
			ac.ignite()
			say("Aircraft on fire")
			_raise_heat(3, "Aircraft shot")
			return true
		return false
	if c.kind == "tank":
		return false
	if local.z < -(float(c.data["length"]) / 2.0 - 1.7) and local.y < 1.25:
		c.ignite()
		if not c.exploded.is_connected(_on_car_exploded):
			c.exploded.connect(_on_car_exploded, CONNECT_ONE_SHOT)
		say("Engine on fire - 10 seconds to blow")
		_raise_heat(2, "Vehicle shot")
		return true
	if local.y < 0.75 or local.y > 1.8:
		return false
	if c.driver == null or c.driver_dead:
		return false
	c.driver_dead = true
	c.driver.rotation.x = -0.9
	c.driver.rotation.z = 0.3
	_blood(hit_pos)
	_raise_heat(5, "Driver shot")
	return true

func _blood(pos: Vector3) -> void:
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(0.55, 0.02, 0.03)
	m.roughness = 0.3
	for i in 7:
		var mi := MeshInstance3D.new()
		var sp := SphereMesh.new()
		sp.radius = randf_range(0.02, 0.07)
		sp.height = sp.radius * 2.0
		mi.mesh = sp
		mi.material_override = m
		mi.position = pos + Vector3(randf_range(-0.15, 0.15), randf_range(-0.12, 0.12), randf_range(-0.15, 0.15))
		add_child(mi)
		get_tree().create_timer(14.0).timeout.connect(mi.queue_free)


# ------------------------------------------------------------------ health, arrest, respawn

func luke_speed() -> float:
	if mode == Mode.DRIVING or mode == Mode.OPENING_OUT:
		return car.vel.length()
	return Vector2(luke.velocity.x, luke.velocity.z).length()

func hurt_luke(amount: float, why: String) -> void:
	if dead_t > 0.0:
		return
	health -= amount
	view.sound("pain_%d" % (randi() % 3), -6.0)
	if health <= 0.0:
		health = 0.0
		dead_t = 4.0
		say("Wasted - %s" % why)

func _health_tick(dt: float) -> void:
	if dead_t > 0.0:
		dead_t -= dt
		if dead_t <= 0.0:
			_respawn(false)
	elif health < 100.0 and heat == 0:
		health = min(100.0, health + 2.0 * dt)
	if Input.is_physical_key_pressed(KEY_H) and bandages > 0 and health < 100.0 and dead_t <= 0.0 and not menu_open:
		bandages -= 1
		health = min(100.0, health + 40.0)
	hud_health.text = "Health %d%s" % [int(health), "   [H] bandage x%d" % bandages if bandages > 0 else ""]

func busted() -> void:
	var fine := int(cash * 0.1)
	cash -= fine
	say("Busted. Fine: %s EUR" % _fmt(fine))
	_respawn(true)

func _respawn(arrested: bool) -> void:
	health = 100.0
	dead_t = 0.0
	heat = 0
	police.clear()
	if mode == Mode.DRIVING or mode == Mode.OPENING_OUT:
		car.driven = false
		car.door_target = 0.0
	mode = Mode.FOOT
	luke.visible = true
	luke_shape.disabled = false
	cam_dist = 5.5
	var g: Dictionary = world_data["garage"]["start"]
	luke.global_position = Vector3(g["x"], 0.1, g["z"])
	luke.velocity = Vector3.ZERO
	if not arrested:
		cash = int(cash * 0.95)
	_save_game()


# ------------------------------------------------------------------ rockets, fire, explosions

func fire_cannon(tk: Tank) -> void:
	tk.cannon_cd = 2.2
	view.fire()
	var origin := tk.barrel_tip.global_position
	var dir := -tk.barrel_tip.global_transform.basis.z
	# the barrel is slaved to the turret, which tracks the camera: aim by the camera ray, shell leaves the muzzle
	var cdir := -cam.global_transform.basis.z
	var q := PhysicsRayQueryParameters3D.create(cam.global_position, cam.global_position + cdir * 700.0)
	q.exclude = [luke.get_rid(), tk.get_rid()]
	var hit := get_world_3d().direct_space_state.intersect_ray(q)
	var target: Vector3 = hit["position"] if not hit.is_empty() else cam.global_position + cdir * 700.0
	_tracer(origin, target)
	_explode(target, 9.0)
	tk.pitch_load = -0.03
	shake = maxf(shake, 0.6)
	_raise_heat(5, "Tank fired")

func fire_rocket() -> void:
	view.fire()
	rockets -= 1
	rocket_cd = 1.4
	var origin := cam.global_position + (-cam.global_transform.basis.z) * 1.5 + Vector3(0.3, -0.25, 0)
	var dir := -cam.global_transform.basis.z
	var r := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.07
	cm.bottom_radius = 0.07
	cm.height = 0.9
	r.mesh = cm
	var rm := StandardMaterial3D.new()
	rm.albedo_color = Color(0.25, 0.27, 0.22)
	r.material_override = rm
	add_child(r)
	r.global_position = origin
	r.look_at(origin + dir, Vector3.UP)
	r.rotate_object_local(Vector3.RIGHT, PI / 2.0)
	var l := OmniLight3D.new()
	l.light_color = Color(1.0, 0.6, 0.2)
	l.omni_range = 10.0
	l.light_energy = 2.5
	r.add_child(l)
	projectiles.append({"node": r, "dir": dir, "life": 5.0})
	_raise_heat(3, "Rocket fired")
	_save_game()

func _projectiles_tick(dt: float) -> void:
	for p in projectiles.duplicate():
		var n: Node3D = p["node"]
		var a := n.global_position
		var b: Vector3 = a + p["dir"] * 70.0 * dt
		var q := PhysicsRayQueryParameters3D.create(a, b)
		q.exclude = [luke.get_rid()]
		var hit := get_world_3d().direct_space_state.intersect_ray(q)
		p["life"] -= dt
		if not hit.is_empty():
			_explode(hit["position"], 9.0)
			n.queue_free()
			projectiles.erase(p)
		elif p["life"] <= 0.0:
			n.queue_free()
			projectiles.erase(p)
		else:
			n.global_position = b

func _on_car_exploded(c: Car) -> void:
	var at := c.global_position + Vector3(0, 1.0, 0)
	c.wreck()
	_explode(at, 8.0)
	if mode == Mode.DRIVING and car == c:
		hurt_luke(1000.0, "car exploded")
		mode = Mode.FOOT
		luke.visible = true
		luke_shape.disabled = false

func _explode(pos: Vector3, radius: float) -> void:
	view.sound("blast", -3.0 - minf(32.0,pos.distance_to(luke.position)*.35))
	if boomtest:
		print("BOOM at ", pos, " cars near: ", _all_cars().filter(func(c): return c.global_position.distance_to(pos) < 12.0).map(func(c): return c.name))
	# visual
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = Color(1.0, 0.55, 0.12, 0.9)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	var b := MeshInstance3D.new()
	var sm := SphereMesh.new()
	b.mesh = sm
	b.material_override = m
	b.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(b)
	b.global_position = pos
	var l := OmniLight3D.new()
	l.light_color = Color(1.0, 0.6, 0.2)
	l.omni_range = radius * 5.0
	l.light_energy = 12.0
	b.add_child(l)
	var tw := create_tween()
	tw.tween_property(b, "scale", Vector3.ONE * radius * 1.1, 0.35)
	tw.parallel().tween_property(m, "albedo_color:a", 0.0, 0.7)
	tw.parallel().tween_property(l, "light_energy", 0.0, 0.7)
	tw.tween_callback(b.queue_free)
	# damage
	for d in deer:
		if not d.dead and d.global_position.distance_to(pos) < radius * 1.3:
			d.damage(500.0)
	for c in _all_cars() + police.cars:
		if c.wrecked:
			continue
		var dist: float = c.global_position.distance_to(pos)
		if dist < radius * 1.2:
			if c.driver != null and not c.driver_dead:
				c.driver_dead = true
				c.driver.rotation.x = -0.9
				_blood(c.global_position + Vector3(0, 1.3, 0))
			if dist < radius * 0.55:
				_on_car_exploded(c)
			elif not c.burning:
				c.ignite()
				if not c.exploded.is_connected(_on_car_exploded):
					c.exploded.connect(_on_car_exploded, CONNECT_ONE_SHOT)
	if peds != null:
		peds.blast(pos, radius * 1.2)
	for o in police.officers.duplicate():
		if o["node"].global_position.distance_to(pos) < radius:
			o["node"].rotation.x = -PI / 2.0
			o["node"].position.y = 0.2
			police.officers.erase(o)
	for f in fleeing.duplicate():
		if f["node"].global_position.distance_to(pos) < radius:
			f["node"].rotation.x = -PI / 2.0
			fleeing.erase(f)
			_blood(f["node"].global_position + Vector3(0, 0.3, 0))
	var dl := luke.global_position.distance_to(pos)
	if dl < radius * 1.2:
		hurt_luke(120.0 * (1.0 - dl / (radius * 1.2)) + 20.0, "caught in the blast")
	_raise_heat(5, "Explosion")
	shake = 0.6
