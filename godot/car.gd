class_name Car
extends CharacterBody3D
# Arcade-but-grounded car: power-limited acceleration, speed-sensitive steering,
# mild lateral slip (handbrake slides a little more). Tuned from the web game's Charger.

var data: Dictionary
var kind := "charger"
var ai := false
var road: Dictionary = {}
var road_dir := 1.0
var turn_cool := 0.0
var lane := 3.4
var driver: Node3D = null
var driver_dead := false
var stolen := false
var ai_speed := 13.0
var blocked_t := 0.0
signal exploded(c)
var burning := false
var burn_t := 0.0
var wrecked := false
var flames: Array[MeshInstance3D] = []
var fire_light: OmniLight3D = null
var chase_target: Node3D = null
var chase_stop := 9.0
var siren_t := 0.0
static var all_roads: Array = []
var model: Node3D
var spins: Array[Node3D] = []
var pivots: Array[Node3D] = []
var door_pivot: Node3D
var door_mat: StandardMaterial3D
var door_open := 0.0          # 0 closed .. 1 fully open
var door_target := 0.0
var vel := Vector3.ZERO       # world-space velocity (xz)
var steer := 0.0
var driven := false
var kw := 520.0
var mass := 1760.0
var top_ms := 79.4
var wheelbase := 2.97
var cdA := 1.44
var grip_mul := 1.0
var brake_decel := 11.0
var paint_mats: Array[StandardMaterial3D] = []

func setup(k: String) -> void:
	kind = k
	data = JSON.parse_string(FileAccess.get_file_as_string("res://cars/%s.json" % k))
	kw = data.get("kw", 520.0)
	mass = data.get("mass", 1760.0)
	top_ms = data.get("top", 79.4)
	var packed: PackedScene = load("res://cars/%s.glb" % k)
	model = packed.instantiate()
	add_child(model)
	for i in int(data.get("spins", 4)):
		var s := model.find_child("spin%d" % i, true, false)
		if s: spins.append(s)
	for i in 2:
		var p := model.find_child("pivot%d" % i, true, false)
		if p: pivots.append(p)
	var cs := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(data["width"] - 0.1, 1.1, data["length"] - 0.3)
	cs.shape = box
	cs.position = Vector3(0, 0.65, 0)
	add_child(cs)
	_find_paint()
	_build_door()

func _find_paint() -> void:
	for n in model.find_children("*", "MeshInstance3D", true, false):
		var mi := n as MeshInstance3D
		for i in mi.mesh.get_surface_count():
			var m := mi.mesh.surface_get_material(i)
			if m is StandardMaterial3D:
				var c := (m as StandardMaterial3D).albedo_color
				if abs(c.r - 0.051) < 0.01 and abs(c.g - 0.055) < 0.01 and abs(c.b - 0.0706) < 0.01:
					var dm := m.duplicate() as StandardMaterial3D
					mi.mesh.surface_set_material(i, dm)
					paint_mats.append(dm)

func set_paint(c: Color) -> void:
	for m in paint_mats:
		m.albedo_color = c
	if door_mat != null:
		door_mat.albedo_color = c

func set_spec(new_kw: float, new_mass: float, new_top_ms: float, new_grip: float, brake100: float) -> void:
	kw = new_kw
	mass = new_mass
	top_ms = new_top_ms
	grip_mul = new_grip / 0.62
	brake_decel = 11.0 * 42.0 / brake100
	var froll := 0.015 * mass * 9.81
	cdA = max(0.3, (0.85 * kw * 1000.0 / top_ms - froll) / (0.6125 * top_ms * top_ms))

func _build_door() -> void:
	var seat: Array = data["driverSeat"]
	var half_w: float = data["width"] / 2.0
	door_pivot = Node3D.new()
	door_pivot.name = "DriverDoor"
	door_pivot.position = Vector3(-half_w + 0.01, 0.0, seat[2] - 0.55)   # hinge at the door's front edge
	add_child(door_pivot)
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = Vector3(0.05, 0.78, 1.15)
	mi.mesh = b
	mi.position = Vector3(-0.03, 0.85, 0.575)
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(0.051, 0.055, 0.0706)
	m.metallic = 0.28
	m.roughness = 0.22
	mi.material_override = m
	door_mat = m
	door_pivot.add_child(mi)
	var handle := MeshInstance3D.new()
	var hb := BoxMesh.new()
	hb.size = Vector3(0.04, 0.04, 0.16)
	handle.mesh = hb
	handle.position = Vector3(-0.06, 1.05, 1.0)
	var hm := StandardMaterial3D.new()
	hm.albedo_color = Color(0.75, 0.75, 0.78)
	hm.metallic = 1.0
	hm.roughness = 0.2
	handle.material_override = hm
	door_pivot.add_child(handle)

func door_point() -> Vector3:
	# world position of the driver's door handle area
	return door_pivot.global_position + global_transform.basis * Vector3(-0.3, 0.0, 0.55)

func door_exit_point() -> Vector3:
	return global_position + global_transform.basis * Vector3(-(data["width"] / 2.0 + 0.9), 0.1, data["driverSeat"][2])

func forward() -> Vector3:
	return -global_transform.basis.z

func kmh() -> float:
	return vel.length() * 3.6

func ignite() -> void:
	if burning or wrecked:
		return
	burning = true
	burn_t = 0.0
	fire_light = OmniLight3D.new()
	fire_light.light_color = Color(1.0, 0.55, 0.15)
	fire_light.omni_range = 14.0
	fire_light.light_energy = 3.0
	fire_light.position = Vector3(0, 1.2, -float(data["length"]) / 2.0 + 1.0)
	add_child(fire_light)
	var m := StandardMaterial3D.new()
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	m.albedo_color = Color(1.0, 0.45, 0.08)
	m.emission_enabled = true
	m.emission = Color(1.0, 0.4, 0.05)
	m.emission_energy_multiplier = 3.0
	for i in 7:
		var f := MeshInstance3D.new()
		var sm := SphereMesh.new()
		sm.radius = 0.22
		sm.height = 0.5
		f.mesh = sm
		f.material_override = m
		f.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		f.position = Vector3(randf_range(-0.5, 0.5), 1.0, -float(data["length"]) / 2.0 + randf_range(0.3, 1.5))
		add_child(f)
		flames.append(f)

func wreck() -> void:
	wrecked = true
	burning = false
	driven = false
	ai = false
	chase_target = null
	for f in flames:
		f.queue_free()
	flames.clear()
	if fire_light != null:
		fire_light.light_energy = 0.8
	var burnt := StandardMaterial3D.new()
	burnt.albedo_color = Color(0.03, 0.03, 0.03)
	burnt.roughness = 1.0
	for n in model.find_children("*", "MeshInstance3D", true, false):
		(n as MeshInstance3D).material_override = burnt
	if door_pivot != null:
		door_pivot.visible = false
	vel = Vector3.ZERO

func _physics_process(dt: float) -> void:
	if wrecked:
		return
	if burning:
		burn_t += dt
		for f in flames:
			f.scale = Vector3.ONE * randf_range(0.7, 1.5)
			f.position.y = 1.0 + randf() * 0.5 + burn_t * 0.04
		fire_light.light_energy = randf_range(2.0, 4.5)
		if burn_t >= 10.0:
			exploded.emit(self)
			return
	# door animation (always runs, even parked)
	door_open = move_toward(door_open, door_target, dt / 0.65)
	door_pivot.rotation.y = -deg_to_rad(68.0) * ease(door_open, -1.6) if door_open > 0.0 else 0.0
	var thr := 0.0
	var brk := 0.0
	var steer_in := 0.0
	var hand := false
	if driven:
		thr = Input.get_action_strength("move_forward")
		brk = Input.get_action_strength("move_back")
		steer_in = Input.get_action_strength("move_left") - Input.get_action_strength("move_right")
		hand = Input.is_physical_key_pressed(KEY_SPACE)
	elif chase_target != null:
		var cin := _chase_input(dt)
		thr = cin.x
		brk = cin.y
		steer_in = cin.z
	elif ai:
		var inp := _ai_input(dt)
		thr = inp.x
		brk = inp.y
		steer_in = inp.z
	else:
		brk = 1.0 if vel.length() > 0.2 else 0.0
	var fwd := forward()
	var right := global_transform.basis.x
	var vf := vel.dot(fwd)
	var vl := vel.dot(right)
	# throttle / brake
	var a := 0.0
	if thr > 0.0:
		if vf < -0.5:
			a = -brake_decel
		else:
			var p := kw * 1000.0 * 0.85
			a = min(p / (mass * max(vf, 6.0)), 7.6) * thr
	elif brk > 0.0:
		if vf > 0.5:
			a = -brake_decel * brk
		else:
			a = -min(kw * 1000.0 * 0.5 / (mass * max(abs(vf), 6.0)), 4.5) * brk   # reverse
	var drag: float = 0.5 * 1.225 * cdA * vf * abs(vf) / mass + 0.015 * 9.81 * sign(vf)
	if thr == 0.0 and brk == 0.0:
		drag += 1.6 * sign(vf)   # engine braking / rolling losses when coasting
	if brk == 0.0 and thr == 0.0 and abs(vf) < 0.4:
		vf = 0.0
		drag = 0.0
	vf += (a - drag) * dt
	vf = max(vf, -7.5)
	if hand:
		vf = move_toward(vf, 0.0, 7.0 * dt)
	# steering: speed-sensitive, smoothed
	var max_steer: float = 0.52 / (1.0 + abs(vf) / 16.0)
	steer = move_toward(steer, steer_in * max_steer, dt * 2.6)
	var yaw_rate := vf / wheelbase * tan(steer)
	rotation.y += yaw_rate * dt
	# lateral slip decays; handbrake lets the rear step out a little
	var grip := (1.4 if hand else 9.0) * grip_mul
	vl = move_toward(vl, 0.0, grip * max(abs(vl), 1.0) * dt)
	fwd = forward()
	right = global_transform.basis.x
	vel = fwd * vf + right * vl
	velocity = Vector3(vel.x, 0.0, vel.z)
	move_and_slide()
	global_position.y = 0.0
	vel = Vector3(velocity.x, 0.0, velocity.z)
	# visuals
	for s in spins:
		s.rotation.x -= vf / 0.355 * dt
	for p in pivots:
		p.rotation.y = steer


func _ai_input(dt: float) -> Vector3:
	# returns (throttle, brake, steer)
	if road.is_empty() or driver_dead or door_target > 0.0:
		return Vector3(0, 1, 0)
	turn_cool = max(0.0, turn_cool - dt)
	var axis: String = road["axis"]
	var pos := global_position
	var along: float = pos.z if axis == "x" else pos.x
	var across_target: float
	if axis == "x":
		across_target = float(road["at"]) + (lane if road_dir < 0.0 else -lane)
	else:
		across_target = float(road["at"]) + (lane if road_dir > 0.0 else -lane)
	if turn_cool <= 0.0:
		for r2 in all_roads:
			if r2["axis"] == axis or r2 == road:
				continue
			var cross: float = float(r2["at"])
			var other: float = pos.x if axis == "x" else pos.z
			if abs(along - cross) < 2.5 and other >= float(r2["from"]) and other <= float(r2["to"]) and float(road["at"]) > -450.0 and float(road["at"]) < 450.0:
				turn_cool = 3.0 if chase_target != null else 5.0
				if chase_target != null:
					var tp := chase_target.global_position
					var here := Vector3(pos.x, 0, pos.z)
					var best_d := _after(road, road_dir, along, axis).distance_to(tp)
					var pick_r := road
					var pick_d := road_dir
					for dd in [-1.0, 1.0]:
						var pt := (Vector3(float(road["at"]), 0, cross + dd * 40.0) if r2["axis"] == "z" and false else Vector3(here.x + dd * 40.0, 0, here.z)) if r2["axis"] == "z" else Vector3(here.x, 0, here.z + dd * 40.0)
						var dist := pt.distance_to(tp)
						if dist < best_d - 5.0:
							best_d = dist
							pick_r = r2
							pick_d = dd
					if pick_r != road:
						road = pick_r
						road_dir = pick_d
						return Vector3(0.0, 0.4, 0.0)
				elif randf() < 0.4:
					road = r2
					road_dir = 1.0 if randf() < 0.5 else -1.0
					return Vector3(0.0, 0.4, 0.0)
				break
	var a2 := along + road_dir * 16.0
	if a2 > float(road["to"]) or a2 < float(road["from"]):
		road_dir = -road_dir
		a2 = along + road_dir * 16.0
	if axis == "x":
		across_target = float(road["at"]) + (lane if road_dir < 0.0 else -lane)
	else:
		across_target = float(road["at"]) + (lane if road_dir > 0.0 else -lane)
	var target := Vector3(across_target, 0, a2) if axis == "x" else Vector3(a2, 0, across_target)
	var to_t := target - pos
	var desired := atan2(-to_t.x, -to_t.z)
	var err := wrapf(desired - rotation.y, -PI, PI)
	var speed_goal := ai_speed
	if abs(err) > 0.5:
		speed_goal = 5.0
	# obstacle ahead
	var space := get_world_3d().direct_space_state
	var from := pos + Vector3(0, 0.7, 0) + forward() * (float(data["length"]) / 2.0 + 0.2)
	var q := PhysicsRayQueryParameters3D.create(from, from + forward() * 14.0)
	q.exclude = [get_rid()]
	var hit := space.intersect_ray(q)
	var brake := 0.0
	if not hit.is_empty():
		var d: float = from.distance_to(hit["position"])
		speed_goal = min(speed_goal, max(0.0, (d - 4.0) * 1.2))
		blocked_t += dt
	else:
		blocked_t = 0.0
	var vf := vel.dot(forward())
	var thr := 1.0 if vf < speed_goal else 0.0
	if vf > speed_goal + 1.0:
		brake = 0.6
	return Vector3(thr, brake, clamp(err * 1.6, -1.0, 1.0))


func _after(r: Dictionary, dir: float, along: float, axis: String) -> Vector3:
	var a := along + dir * 40.0
	return Vector3(float(r["at"]), 0, a) if axis == "x" else Vector3(a, 0, float(r["at"]))

func _nearest_road() -> Dictionary:
	var best := {}
	var bd := 1e9
	var p := global_position
	for r in all_roads:
		if float(r["at"]) < -460.0 or float(r["at"]) > 500.0:
			continue
		var along: float = p.z if r["axis"] == "x" else p.x
		var across: float = p.x if r["axis"] == "x" else p.z
		if along < float(r["from"]) or along > float(r["to"]):
			continue
		var d: float = abs(across - float(r["at"]))
		if d < bd:
			bd = d
			best = r
	return best

func _chase_input(dt: float) -> Vector3:
	var to_t0 := chase_target.global_position - global_position
	to_t0.y = 0.0
	var los := true
	if to_t0.length() > 25.0:
		var sp := get_world_3d().direct_space_state
		var a := global_position + Vector3(0, 1.0, 0)
		var q0 := PhysicsRayQueryParameters3D.create(a, chase_target.global_position + Vector3(0, 1.0, 0))
		q0.exclude = [get_rid()]
		los = sp.intersect_ray(q0).is_empty()
	if not los:
		if road.is_empty() or _road_dist() > 14.0:
			road = _nearest_road()
			if not road.is_empty():
				var along0: float = global_position.z if road["axis"] == "x" else global_position.x
				var tgt_al: float = chase_target.global_position.z if road["axis"] == "x" else chase_target.global_position.x
				road_dir = 1.0 if tgt_al > along0 else -1.0
		if not road.is_empty():
			ai_speed = 26.0
			var r_in := _ai_input(dt)
			return r_in
	return _chase_direct(dt)

func _road_dist() -> float:
	var p := global_position
	var across: float = p.x if road["axis"] == "x" else p.z
	return abs(across - float(road["at"]))

func _chase_direct(dt: float) -> Vector3:
	var to_t := chase_target.global_position - global_position
	to_t.y = 0.0
	var dist := to_t.length()
	var desired := atan2(-to_t.x, -to_t.z)
	var err := wrapf(desired - rotation.y, -PI, PI)
	var vf := vel.dot(forward())
	var space := get_world_3d().direct_space_state
	var from := global_position + Vector3(0, 0.7, 0) + forward() * (float(data["length"]) / 2.0 + 0.2)
	var q := PhysicsRayQueryParameters3D.create(from, from + forward() * 10.0)
	q.exclude = [get_rid()]
	var hit := space.intersect_ray(q)
	var steer_v: float = clamp(err * 1.8, -1.0, 1.0)
	if not hit.is_empty() and from.distance_to(hit["position"]) < 7.0:
		# wall or car ahead: back off and turn
		blocked_t += dt
		if blocked_t > 0.8:
			return Vector3(0.0, 1.0, -steer_v)
	else:
		blocked_t = 0.0
	if blocked_t > 0.8:
		return Vector3(0.0, 1.0, -steer_v)
	var goal := 30.0 if abs(err) < 0.5 else 9.0
	if dist < chase_stop + 6.0:
		goal = 0.0
	var thr := 1.0 if vf < goal else 0.0
	var brk := 0.0
	if vf > goal + 2.0:
		brk = 0.8
	return Vector3(thr, brk, steer_v)
