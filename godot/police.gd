class_name Police
extends Node
# Wanted-level response: patrol cars chase, officers get out on foot to arrest, shoot from 3 stars,
# helicopters from 3 stars (two at 5).

var g                      # main game node
var cars: Array[Car] = []
var officers: Array = []    # {node, shootT}
var helis: Array = []
var spawn_cool := 0.0
var arrest_t := 0.0
var exit_done := {}

func clear() -> void:
	for c in cars:
		c.queue_free()
	cars.clear()
	for o in officers:
		o["node"].queue_free()
	officers.clear()
	for h in helis:
		h["node"].queue_free()
	helis.clear()
	exit_done.clear()
	arrest_t = 0.0

func _target_node() -> Node3D:
	return g.car if g.mode == g.Mode.DRIVING else g.luke

func tick(dt: float) -> void:
	var heat: int = g.heat
	if heat == 0:
		if not cars.is_empty() or not helis.is_empty() or not officers.is_empty():
			clear()
		return
	var tgt := _target_node()
	var want_cars := 1 if heat == 1 else (2 if heat <= 3 else 3)
	spawn_cool -= dt
	if cars.size() < want_cars and spawn_cool <= 0.0:
		spawn_cool = 2.0
		_spawn_car(tgt)
	var near := false
	for c in cars:
		c.chase_target = tgt
		c.siren_t += dt
		var d := Vector2(c.global_position.x - tgt.global_position.x, c.global_position.z - tgt.global_position.z).length()
		if d < 50.0:
			near = true
		if d > 260.0:
			_respawn_ahead(c, tgt)
		# on-foot arrest team
		var slow: bool = g.luke_speed() < 5.0
		if d < 14.0 and slow and not exit_done.has(c):
			exit_done[c] = true
			_officers_out(c)
		elif d > 30.0 and exit_done.has(c) and not _has_officers_of(c):
			exit_done.erase(c)
	if near:
		g.heat_t = max(g.heat_t, 30.0)
	_officers_tick(dt, tgt)
	_helis_tick(dt, tgt)

func _has_officers_of(c: Car) -> bool:
	for o in officers:
		if o["car"] == c:
			return true
	return false

func _spawn_car(tgt: Node3D) -> void:
	var roads: Array = g.world_data["roads"]
	for i in 25:
		var r: Dictionary = roads[randi() % roads.size()]
		if r["axis"] != "x" and r["axis"] != "z":
			continue
		var along := randf_range(max(float(r["from"]), -420.0), min(float(r["to"]), 440.0))
		var p := Vector3(float(r["at"]), 0, along) if r["axis"] == "x" else Vector3(along, 0, float(r["at"]))
		var d := Vector2(p.x - tgt.global_position.x, p.z - tgt.global_position.z).length()
		if d < 70.0 or d > 170.0:
			continue
		var c := Car.new()
		c.setup("patrol")
		c.chase_target = tgt
		c.position = p
		c.rotation.y = atan2(-(tgt.global_position.x - p.x), -(tgt.global_position.z - p.z))
		g.add_child(c)
		_siren_lights(c)
		cars.append(c)
		return

func _respawn_ahead(c: Car, tgt: Node3D) -> void:
	var a := randf() * TAU
	c.global_position = tgt.global_position + Vector3(cos(a), 0, sin(a)) * 120.0
	c.vel = Vector3.ZERO

func _siren_lights(c: Car) -> void:
	for s in [-0.4, 0.4]:
		var l := OmniLight3D.new()
		l.position = Vector3(s, 1.7, 0.2)
		l.light_color = Color(1, 0.1, 0.1) if s < 0.0 else Color(0.2, 0.3, 1.0)
		l.omni_range = 9.0
		l.light_energy = 2.0
		l.name = "Siren%d" % (0 if s < 0.0 else 1)
		c.add_child(l)

func _officers_out(c: Car) -> void:
	c.door_target = 1.0
	for i in 2:
		var o: Node3D = g._make_human(Color(0.1, 0.15, 0.4))
		g.add_child(o)
		o.global_position = c.door_exit_point() + Vector3(i * 0.9, 0, 0)
		officers.append({"node": o, "car": c, "shootT": randf_range(0.5, 1.5)})

func _officers_tick(dt: float, tgt: Node3D) -> void:
	var touching := false
	var luke_pos: Vector3 = g.luke.global_position if g.mode != g.Mode.DRIVING else g.car.global_position
	for o in officers:
		var n: Node3D = o["node"]
		var to := luke_pos - n.global_position
		to.y = 0.0
		var d := to.length()
		if d > 1.2:
			n.global_position += to.normalized() * 5.2 * dt
			n.rotation.y = atan2(-to.x, -to.z) + PI
		else:
			touching = true
		if g.heat >= 3 and d < 40.0:
			o["shootT"] -= dt
			if o["shootT"] <= 0.0:
				o["shootT"] = randf_range(0.7, 1.4)
				if randf() < 0.3:
					g.hurt_luke(randf_range(5.0, 9.0), "shot by police")
	if touching and g.luke_speed() < 5.0:
		arrest_t += dt
		g.say("Arrested in %.1f..." % max(0.0, 1.2 - arrest_t))
		if arrest_t >= 1.2:
			arrest_t = 0.0
			g.busted()
	else:
		arrest_t = max(0.0, arrest_t - dt)

func _helis_tick(dt: float, tgt: Node3D) -> void:
	var want := 0 if g.heat < 3 else (1 if g.heat < 5 else 2)
	while helis.size() < want:
		var h := _make_heli()
		g.add_child(h)
		h.global_position = tgt.global_position + Vector3(150, 60, 150)
		helis.append({"node": h, "a": randf() * TAU, "rotor": h.get_node("Rotor")})
	while helis.size() > want:
		helis.pop_back()["node"].queue_free()
	for h in helis:
		h["a"] += dt * 0.3
		var goal: Vector3 = tgt.global_position + Vector3(cos(h["a"]), 0, sin(h["a"])) * 40.0 + Vector3(0, 48, 0)
		var n: Node3D = h["node"]
		var prev := n.global_position
		n.global_position = n.global_position.lerp(goal, min(1.0, dt * 1.1))
		var mv := n.global_position - prev
		if mv.length() > 0.01:
			n.rotation.y = lerp_angle(n.rotation.y, atan2(-mv.x, -mv.z), min(1.0, 2.0 * dt))
		h["rotor"].rotation.y += dt * 35.0
		n.get_node("Spot").look_at(tgt.global_position + Vector3(0, 0.5, 0))

func _make_heli() -> Node3D:
	var h := Node3D.new()
	var body := StandardMaterial3D.new()
	body.albedo_color = Color(0.08, 0.09, 0.11)
	body.metallic = 0.5
	body.roughness = 0.4
	var glass := StandardMaterial3D.new()
	glass.albedo_color = Color(0.15, 0.25, 0.3)
	glass.metallic = 0.8
	glass.roughness = 0.1
	var fus := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 1.5
	sm.height = 3.0
	fus.mesh = sm
	fus.scale = Vector3(1.0, 0.9, 1.7)
	fus.material_override = body
	h.add_child(fus)
	var cab := MeshInstance3D.new()
	cab.mesh = sm
	cab.scale = Vector3(0.9, 0.7, 1.1)
	cab.position = Vector3(0, 0.2, -1.5)
	cab.material_override = glass
	h.add_child(cab)
	var boom := MeshInstance3D.new()
	var bm := BoxMesh.new()
	bm.size = Vector3(0.3, 0.3, 5.5)
	boom.mesh = bm
	boom.position = Vector3(0, 0.3, 4.2)
	boom.material_override = body
	h.add_child(boom)
	var rotor := Node3D.new()
	rotor.name = "Rotor"
	rotor.position = Vector3(0, 1.8, 0)
	for i in 2:
		var b := MeshInstance3D.new()
		var rb := BoxMesh.new()
		rb.size = Vector3(13.0, 0.05, 0.35)
		b.mesh = rb
		b.rotation.y = i * PI / 2.0
		b.material_override = body
		rotor.add_child(b)
	h.add_child(rotor)
	var spot := SpotLight3D.new()
	spot.name = "Spot"
	spot.position = Vector3(0, -1.2, -1.0)
	spot.spot_range = 140.0
	spot.spot_angle = 9.0
	spot.light_energy = 40.0
	spot.light_color = Color(0.9, 0.95, 1.0)
	h.add_child(spot)
	return h
