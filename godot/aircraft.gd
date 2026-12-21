class_name Aircraft
extends Car
# Procedural aircraft: light plane, airliner, helicopter, military jet. Each has a pilot who dies when the
# cockpit glass is hit; a dead pilot means the aircraft crashes and explodes. Parked ones can be stolen and flown.

const CFG := {
	"light": {"len": 8.4, "span": 10.8, "r": 0.62, "stall": 24.0, "rot": 30.0, "vmax": 62.0, "acc": 11.0, "alt": 150.0, "seat": [-0.35, 1.1, -1.5], "cab": 2.6, "chase": 17.0},
	"airliner": {"len": 36.0, "span": 34.0, "r": 2.0, "stall": 55.0, "rot": 70.0, "vmax": 150.0, "acc": 14.0, "alt": 320.0, "seat": [-0.7, 2.2, -16.0], "cab": 5.0, "chase": 55.0},
	"heli": {"len": 9.0, "span": 11.0, "r": 0.95, "stall": 0.0, "rot": 0.0, "vmax": 55.0, "acc": 9.0, "alt": 110.0, "seat": [-0.45, 0.9, -1.6], "cab": 2.6, "chase": 20.0},
	"jet": {"len": 15.0, "span": 9.5, "r": 0.8, "stall": 48.0, "rot": 62.0, "vmax": 260.0, "acc": 26.0, "alt": 400.0, "seat": [0.0, 1.35, -4.8], "cab": 4.2, "chase": 30.0},
}

var type := "light"
var cfg: Dictionary
var thr := 0.0
var speed_a := 0.0
var on_ground := true
var crashing := false
var yaw_a := 0.0
var pitch_a := 0.0
var roll_a := 0.0
var rotors: Array[Node3D] = []
var props: Array[Node3D] = []
var parked := true
# AI circling
var orbit_c := Vector3.ZERO
var orbit_r := 300.0
var orbit_a := 0.0
var orbit_dir := 1.0
var alt := 150.0
var vy := 0.0
var lift := 0.0

func setup(k: String) -> void:
	kind = k
	type = k
	is_aircraft = true
	cfg = CFG[k]
	data = {"width": cfg["r"] * 2.0, "length": cfg["len"], "driverSeat": cfg["seat"], "wheelbaseZ": [-1.0, 1.0], "spins": 0, "kw": 400.0, "mass": 3000.0, "top": cfg["vmax"]}
	chase_dist = cfg["chase"]
	model = Node3D.new()
	add_child(model)
	_build_model()
	var cs := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(cfg["r"] * 2.0, cfg["r"] * 1.6, cfg["len"])
	cs.shape = box
	cs.position = Vector3(0, cfg["r"] + 0.7, 0)
	add_child(cs)
	collision_layer = 1
	alt = cfg["alt"]

func _m(c: Color, metal := 0.3, rough := 0.5) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.metallic = metal
	m.roughness = rough
	return m

func _mi(parent: Node3D, mesh: Mesh, pos: Vector3, mat: Material, rot := Vector3.ZERO, scl := Vector3.ONE) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.position = pos
	mi.rotation = rot
	mi.scale = scl
	mi.material_override = mat
	parent.add_child(mi)
	return mi

func _box(parent: Node3D, size: Vector3, pos: Vector3, mat: Material, rot := Vector3.ZERO) -> MeshInstance3D:
	var b := BoxMesh.new()
	b.size = size
	return _mi(parent, b, pos, mat, rot)

func _cyl(parent: Node3D, r: float, h: float, pos: Vector3, mat: Material, rot := Vector3.ZERO) -> MeshInstance3D:
	var c := CylinderMesh.new()
	c.top_radius = r
	c.bottom_radius = r
	c.height = h
	return _mi(parent, c, pos, mat, rot)

func _build_model() -> void:
	var L: float = cfg["len"]
	var R: float = cfg["r"]
	var span: float = cfg["span"]
	var yo := R + 0.7   # fuselage centre height (belly clears the ground by the gear)
	var palette := {
		"light": [Color(0.93, 0.93, 0.95), Color(0.7, 0.08, 0.08)],
		"airliner": [Color(0.95, 0.95, 0.97), Color(0.1, 0.25, 0.55)],
		"heli": [Color(0.12, 0.3, 0.55), Color(0.92, 0.8, 0.1)],
		"jet": [Color(0.38, 0.42, 0.33), Color(0.2, 0.22, 0.18)],
	}
	var body := _m(palette[type][0], 0.35, 0.35)
	var accent := _m(palette[type][1], 0.3, 0.45)
	var dark := _m(Color(0.07, 0.07, 0.08), 0.6, 0.5)
	var glass := _m(Color(0.1, 0.2, 0.3, 0.55), 0.9, 0.05)
	glass.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	# fuselage
	var cap := CapsuleMesh.new()
	cap.radius = R
	cap.height = L
	var fus := _mi(model, cap, Vector3(0, yo, 0), body, Vector3(PI / 2.0, 0, 0))
	if type == "heli":
		fus.scale = Vector3(1.0, 1.0, 0.62)   # shorter pod
		fus.rotation = Vector3(PI / 2.0, 0, 0)
		fus.scale = Vector3(1.0, 0.62, 1.0)
	# stripe
	_box(model, Vector3(R * 2.05, 0.18, L * 0.5), Vector3(0, yo - R * 0.2, 0.0), accent)
	# cockpit glass (the part that must be shot)
	var cab: float = cfg["cab"]
	var cg := SphereMesh.new()
	cg.radius = R * 0.95
	cg.height = R * 1.9
	var g := _mi(model, cg, Vector3(0, yo + R * 0.35, -L / 2.0 + cab * 0.55), glass, Vector3.ZERO, Vector3(1.0, 0.75, cab / (R * 1.9) * 0.9))
	g.name = "CockpitGlass"
	if type == "heli":
		g.scale = Vector3(1.0, 0.9, 1.3)
		g.position = Vector3(0, yo + 0.1, -L * 0.28)
	# wings
	if type != "heli":
		var wy := yo - R * 0.35 if type != "jet" else yo - R * 0.1
		var chord := L * (0.2 if type != "jet" else 0.32)
		_box(model, Vector3(span, 0.22, chord), Vector3(0, wy, -L * 0.04), body)
		_box(model, Vector3(span, 0.24, 0.45), Vector3(0, wy, -L * 0.04 + chord / 2.0), accent)
		# tail
		_box(model, Vector3(0.16, R * 2.1, L * 0.12), Vector3(0, yo + R * 1.4, L / 2.0 - L * 0.07), accent, Vector3(0.35, 0, 0))
		_box(model, Vector3(span * 0.34, 0.14, L * 0.1), Vector3(0, yo + R * 0.35, L / 2.0 - L * 0.06), body)
	else:
		_box(model, Vector3(0.22, 0.22, L * 0.62), Vector3(0, yo + 0.3, L * 0.55), body)
		_box(model, Vector3(0.1, 1.5, 0.9), Vector3(0, yo + 0.95, L * 0.84), accent)
		var tr := Node3D.new()
		tr.position = Vector3(0.18, yo + 0.9, L * 0.84)
		model.add_child(tr)
		_box(tr, Vector3(0.04, 1.4, 0.12), Vector3.ZERO, dark)
		props.append(tr)
	# engines / rotors / props / gear
	match type:
		"light":
			var pr := Node3D.new()
			pr.position = Vector3(0, yo, -L / 2.0 - 0.15)
			model.add_child(pr)
			_box(pr, Vector3(0.12, R * 3.2, 0.05), Vector3.ZERO, dark)
			props.append(pr)
			_cyl(model, 0.06, 0.22, Vector3(0, yo, -L / 2.0 - 0.05), dark, Vector3(PI / 2.0, 0, 0))
			_gear(model, [Vector3(-1.2, 0.0, -0.4), Vector3(1.2, 0.0, -0.4), Vector3(0, 0.0, -L * 0.42)], 0.28)
		"airliner":
			for sx in [-1.0, 1.0]:
				for off in [0.28, 0.58]:
					_cyl(model, 1.25, 4.6, Vector3(sx * span * off, yo - R * 0.75, -L * 0.12), body, Vector3(PI / 2.0, 0, 0))
			_box(model, Vector3(R * 2.02, 0.5, L * 0.55), Vector3(0, yo + R * 0.3, 1.5), _m(Color(0.1, 0.12, 0.16), 0.5, 0.2))
			_gear(model, [Vector3(-3.2, 0.0, 1.0), Vector3(3.2, 0.0, 1.0), Vector3(0, 0.0, -L * 0.36)], 0.55)
		"heli":
			var mr := Node3D.new()
			mr.position = Vector3(0, yo + R * 0.62 + 0.55, 0.0)
			model.add_child(mr)
			_cyl(model, 0.12, 0.6, Vector3(0, yo + R * 0.62 + 0.25, 0.0), dark)
			for i in 2:
				_box(mr, Vector3(span, 0.05, 0.32), Vector3.ZERO, dark, Vector3(0, i * PI / 2.0, 0))
			rotors.append(mr)
			for sx in [-1.0, 1.0]:
				_box(model, Vector3(0.08, 0.08, L * 0.6), Vector3(sx * 0.95, 0.35, -0.3), dark)
				_box(model, Vector3(0.08, 0.5, 0.08), Vector3(sx * 0.95, 0.6, -1.2), dark)
				_box(model, Vector3(0.08, 0.5, 0.08), Vector3(sx * 0.95, 0.6, 0.6), dark)
		"jet":
			for sx in [-1.0, 1.0]:
				_cyl(model, 0.55, 3.6, Vector3(sx * 0.95, yo - 0.1, L * 0.2), dark, Vector3(PI / 2.0, 0, 0))
				_cyl(model, 0.4, 0.25, Vector3(sx * 0.95, yo - 0.1, L * 0.2 + 1.85), _m(Color(1.0, 0.45, 0.1), 0.0, 0.4), Vector3(PI / 2.0, 0, 0))
			_gear(model, [Vector3(-1.4, 0.0, 1.0), Vector3(1.4, 0.0, 1.0), Vector3(0, 0.0, -L * 0.3)], 0.3)
	# the pilot visible through the glass
	pilot_holder = Node3D.new()
	model.add_child(pilot_holder)
	var seat: Array = cfg["seat"]
	pilot_holder.position = Vector3(seat[0], seat[1] - 0.2, seat[2])

var pilot_holder: Node3D

func _gear(parent: Node3D, pts: Array, r: float) -> void:
	var tyre := _m(Color(0.05, 0.05, 0.05), 0.0, 0.9)
	for p in pts:
		_cyl(parent, r, 0.22, Vector3(p.x, r, p.z), tyre, Vector3(0, 0, PI / 2.0))
		_box(parent, Vector3(0.1, 0.7, 0.1), Vector3(p.x, r + 0.35, p.z), _m(Color(0.6, 0.6, 0.62), 0.8, 0.3))

# ------------------------------------------------------------ interface used by the rest of the game

func door_point() -> Vector3:
	var seat: Array = cfg["seat"]
	return global_transform * Vector3(-cfg["r"] - 0.3, 0.5, seat[2] + 0.4)

func door_exit_point() -> Vector3:
	var seat: Array = cfg["seat"]
	var p := global_transform * Vector3(-cfg["r"] - 1.8, 0.0, seat[2] + 0.4)
	p.y = 0.1
	return p

func kmh() -> float:
	if not on_ground and not wrecked:
		return 999.0
	return speed_a * 3.6

func set_spec(_a: float, _b: float, _c: float, _d: float, _e: float) -> void:
	pass

func set_paint(_c: Color) -> void:
	pass

func altitude() -> float:
	return global_position.y

func hit_cockpit(local_hit: Vector3) -> bool:
	# anything on the glass dome in front of the wings
	return local_hit.z < -cfg["len"] / 2.0 + cfg["cab"] and local_hit.y > cfg["r"] * 0.9

func kill_pilot() -> void:
	driver_dead = true
	if driver != null:
		driver.rotation.x = -0.8
	if on_ground:
		# a dead pilot on the ground: the aircraft burns and blows up
		ignite()
	else:
		crashing = true

func crash() -> void:
	if wrecked:
		return
	exploded.emit(self)

# ------------------------------------------------------------ flight

func _physics_process(dt: float) -> void:
	door_open = move_toward(door_open, door_target, dt / 0.8)
	if driven:
		parked = false
	if wrecked:
		if global_position.y > 0.05:
			vy -= 9.81 * dt
			global_position.y = max(0.0, global_position.y + vy * dt)
		return
	if burning:
		burn_t += dt
		for f in flames:
			f.scale = Vector3.ONE * randf_range(0.8, 1.8)
			f.position.y = 1.4 + randf() * 0.7
		if fire_light != null:
			fire_light.light_energy = randf_range(2.0, 4.5)
		if burn_t >= 7.0:
			crash()
			return
	for r in rotors:
		r.rotation.y += dt * (8.0 + thr * 45.0 if (driven or not parked or speed_a > 0.5) else 0.0)
	for p in props:
		p.rotation.z += dt * (10.0 + thr * 70.0) if (driven or not parked) else 0.0
	if driven and not driver_dead:
		_fly_player(dt)
	elif crashing:
		_fall(dt)
	elif not parked and ai and not driver_dead:
		_fly_ai(dt)
	else:
		pass
	pitch_load = pitch_a / .56
	roll_load = roll_a / .55
	steer = roll_a
	rotation = Vector3(pitch_a, yaw_a, roll_a)
	if abs(rotation.y - yaw_a) > 0.01 and false:
		pass

func _sync_start() -> void:
	yaw_a = rotation.y
	pitch_a = 0.0
	roll_a = 0.0

func _fly_player(dt: float) -> void:
	var up := 1.0 if Input.is_physical_key_pressed(KEY_SHIFT) else 0.0
	var dn := 1.0 if Input.is_physical_key_pressed(KEY_CTRL) else 0.0
	var w := Input.get_action_strength("move_forward")
	var s := Input.get_action_strength("move_back")
	var a := Input.get_action_strength("move_left")
	var d := Input.get_action_strength("move_right")
	if type == "heli":
		_fly_heli(dt, w, s, a, d)
		return
	thr = clamp(thr + (up - dn) * 0.45 * dt, 0.0, 1.0)
	var vmax: float = cfg["vmax"]
	var drag: float = float(cfg["acc"]) / (vmax * vmax)
	speed_a += (thr * float(cfg["acc"]) - drag * speed_a * speed_a - sin(pitch_a) * 5.5 - (3.0 if on_ground and thr < 0.05 else 0.0) - (8.0 if Input.is_physical_key_pressed(KEY_SPACE) and on_ground else 0.0)) * dt
	speed_a = max(0.0, speed_a)
	var eff: float = clamp(speed_a / max(1.0, float(cfg["stall"])), 0.0, 1.0)
	var rot_speed: float = cfg["rot"]
	if on_ground:
		# steer on the ground, lift the nose past rotation speed
		yaw_a += (a - d) * dt * 0.7 * clamp(speed_a / 8.0, 0.0, 1.0) * (1.0 if speed_a > 0.5 else 0.0)
		if speed_a > rot_speed and s > 0.0:
			pitch_a = lerp(pitch_a, 0.28, min(1.0, 1.5 * dt))
		else:
			pitch_a = lerp(pitch_a, 0.0, min(1.0, 4.0 * dt))
		roll_a = lerp(roll_a, 0.0, min(1.0, 4.0 * dt))
		var f := -global_transform.basis.z
		var p := global_position + Vector3(f.x, 0, f.z).normalized() * speed_a * dt
		global_position = Vector3(p.x, 0.0, p.z)
		if speed_a > rot_speed and pitch_a > 0.1:
			on_ground = false
			vy = 2.0
			global_position.y = 0.5
		_hit_check(dt)
		return
	pitch_a = clamp(pitch_a + (s - w) * 0.8 * eff * dt, -0.9, 0.9)
	roll_a = lerp(roll_a, (a - d) * 0.9 * eff, min(1.0, 2.5 * dt))
	yaw_a += 9.81 * tan(clamp(roll_a, -1.2, 1.2)) / max(speed_a, 12.0) * dt
	var fwd := Vector3(-sin(yaw_a) * cos(pitch_a), sin(pitch_a), -cos(yaw_a) * cos(pitch_a))
	var sink := (1.0 - eff) * 22.0
	vy = lerp(vy, fwd.y * speed_a - sink, min(1.0, 2.0 * dt))
	var mv := Vector3(fwd.x * speed_a, vy, fwd.z * speed_a) * dt
	global_position += mv
	vel = Vector3(mv.x, 0, mv.z) / max(dt, 0.0001)
	if global_position.y <= 0.0:
		global_position.y = 0.0
		if vy > -9.0 and abs(roll_a) < 0.35 and pitch_a < 0.35 and speed_a < float(cfg["vmax"]) * 0.9:
			on_ground = true
			vy = 0.0
			roll_a = 0.0
			pitch_a = max(0.0, pitch_a)
		else:
			crash()
			return
	_hit_check(dt)

func _fly_heli(dt: float, w: float, s: float, a: float, d: float) -> void:
	var up := 1.0 if Input.is_physical_key_pressed(KEY_SPACE) else 0.0
	var dn := 1.0 if Input.is_physical_key_pressed(KEY_CTRL) else 0.0
	var boost := 1.0 if Input.is_physical_key_pressed(KEY_SHIFT) else 0.0
	thr = lerp(thr, 1.0, min(1.0, dt * 0.8))
	yaw_a += (a - d) * 1.1 * dt
	var target_pitch := (w - s) * 0.32 * (1.0 + boost * 0.5)
	pitch_a = lerp(pitch_a, -target_pitch, min(1.0, 2.5 * dt))
	roll_a = lerp(roll_a, (a - d) * 0.18, min(1.0, 2.5 * dt))
	var f := Vector3(-sin(yaw_a), 0, -cos(yaw_a))
	var sp: float = (w - s) * float(cfg["vmax"]) * (0.7 + boost * 0.3)
	speed_a = lerp(speed_a, sp, min(1.0, 1.2 * dt))
	var want_vy := (up - dn) * 9.0
	if on_ground and want_vy <= 0.0:
		want_vy = 0.0
		speed_a = lerp(speed_a, 0.0, min(1.0, 3.0 * dt))
	vy = lerp(vy, want_vy, min(1.0, 2.0 * dt))
	var mv := f * speed_a * dt + Vector3(0, vy * dt, 0)
	global_position += mv
	vel = f * speed_a
	if global_position.y <= 0.0:
		global_position.y = 0.0
		if vy < -9.0:
			crash()
			return
		on_ground = true
		vy = max(vy, 0.0)
	else:
		on_ground = global_position.y < 0.15
	_hit_check(dt)

func _hit_check(dt: float) -> void:
	if wrecked:
		return
	var f := -global_transform.basis.z
	var look: float = max(3.0, abs(speed_a) * dt * 1.5 + float(cfg["len"]) * 0.5)
	var from := global_position + Vector3(0, float(cfg["r"]) + 0.7, 0)
	var q := PhysicsRayQueryParameters3D.create(from, from + f * look)
	q.exclude = [get_rid()]
	var hit := get_world_3d().direct_space_state.intersect_ray(q)
	if not hit.is_empty() and speed_a > 6.0:
		crash()
		return
	var q2 := PhysicsRayQueryParameters3D.create(from, from + Vector3(0, -(float(cfg["r"]) + 0.8 + max(0.0, -vy) * dt), 0))
	q2.exclude = [get_rid()]

func _fall(dt: float) -> void:
	# uncontrolled descent after the pilot dies
	pitch_a = lerp(pitch_a, -0.7, min(1.0, 0.8 * dt))
	roll_a += 0.5 * dt
	speed_a = max(speed_a, 25.0)
	vy -= 9.81 * dt * 1.5
	var f := Vector3(-sin(yaw_a), 0, -cos(yaw_a))
	var mv := f * speed_a * 0.8 * dt + Vector3(0, vy * dt, 0)
	global_position += mv
	yaw_a += 0.25 * dt
	if global_position.y <= 0.0:
		global_position.y = 0.0
		crash()
		return
	_hit_check(dt)

func _fly_ai(dt: float) -> void:
	# kinematic circuit around the orbit centre, nose along the tangent
	var sp: float = float(cfg["vmax"]) * 0.55
	orbit_a += orbit_dir * sp / orbit_r * dt
	var target := orbit_c + Vector3(cos(orbit_a), 0, sin(orbit_a)) * orbit_r
	target.y = alt
	var prev := global_position
	global_position = target
	var mv := global_position - prev
	if mv.length() > 0.001:
		yaw_a = atan2(-mv.x, -mv.z)
	speed_a = sp
	roll_a = -0.25 * orbit_dir
	pitch_a = 0.0
	vel = Vector3(mv.x, 0, mv.z) / max(dt, 0.0001)
	on_ground = false
