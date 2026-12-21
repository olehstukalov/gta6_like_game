class_name Peds
extends Node3D
# City pedestrians: stroll the sidewalk loops, panic at gunfire/explosions, can be shot or run over.

var g
var list: Array = []   # {node, loop, wp, dead, flee_t, flee_dir, speed}
var rng := RandomNumberGenerator.new()
var killed := 0

func build(main, n := 40) -> void:
	g = main
	name = "Peds"
	rng.seed = 2024
	var loops: Array = g.world_data["pedLoops"]
	for i in n:
		var li := rng.randi() % loops.size()
		var h: Node3D = g._make_human(Color.from_hsv(rng.randf(), rng.randf_range(0.3, 0.7), rng.randf_range(0.4, 0.85)), false)
		h.name = "Ped%d" % i
		add_child(h)
		var corners := _corners(loops[li])
		var wp := rng.randi() % 4
		var a: Vector3 = corners[wp]
		var b: Vector3 = corners[(wp + 1) % 4]
		h.position = a.lerp(b, rng.randf())
		list.append({"node": h, "loop": li, "wp": (wp + 1) % 4, "dead": false, "flee_t": 0.0, "flee_dir": Vector3.ZERO, "speed": rng.randf_range(1.2, 1.7), "ph": rng.randf() * 6.0})

func _corners(l: Dictionary) -> Array:
	return [Vector3(l["x0"], 0, l["z0"]), Vector3(l["x1"], 0, l["z0"]), Vector3(l["x1"], 0, l["z1"]), Vector3(l["x0"], 0, l["z1"])]

func tick(dt: float) -> void:
	var loops: Array = g.world_data["pedLoops"]
	var lp: Vector3 = g.luke.global_position
	for p in list:
		if p["dead"]:
			continue
		var n: Node3D = p["node"]
		var far: bool = n.global_position.distance_to(lp) > 220.0
		n.visible = not far
		if far:
			continue
		p["ph"] += dt * 8.0
		if p["flee_t"] > 0.0:
			p["flee_t"] -= dt
			n.global_position += p["flee_dir"] * 5.2 * dt
			n.rotation.y = atan2(-p["flee_dir"].x, -p["flee_dir"].z)
			n.position.y = absf(sin(p["ph"])) * 0.06
			continue
		var c: Array = _corners(loops[p["loop"]])
		var target: Vector3 = c[p["wp"]]
		var to := target - n.global_position
		to.y = 0.0
		if to.length() < 0.6:
			p["wp"] = (p["wp"] + 1) % 4
		else:
			n.global_position += to.normalized() * p["speed"] * dt
			n.rotation.y = atan2(-to.x, -to.z)
			n.position.y = absf(sin(p["ph"] * 0.5)) * 0.03
		# run over
		if g.mode == g.Mode.DRIVING and g.car.kmh() > 22.0 and n.global_position.distance_to(g.car.global_position) < 2.0:
			die(p, g.car.global_position, "Pedestrian run over")

func die(p: Dictionary, at: Vector3, why: String) -> void:
	if p["dead"]:
		return
	p["dead"] = true
	killed += 1
	var n: Node3D = p["node"]
	n.rotation.x = -PI / 2.0
	n.position.y = 0.25
	g._blood(n.global_position + Vector3(0, 0.4, 0))
	_sound("death", n.global_position)
	g._raise_heat(2, why)
	alarm(n.global_position, 40.0)

func alarm(at: Vector3, radius: float) -> void:
	for p in list:
		if p["dead"]:
			continue
		var n: Node3D = p["node"]
		var d := n.global_position.distance_to(at)
		if d < radius:
			var away := n.global_position - at
			away.y = 0.0
			if away.length() < 0.1:
				away = Vector3(rng.randf_range(-1, 1), 0, rng.randf_range(-1, 1))
			p["flee_dir"] = away.normalized()
			if p["flee_t"] <= 0.0:
				_sound("scream_%d" % (rng.randi() % 2), n.global_position)
			p["flee_t"] = 8.0

func _sound(id: String, at: Vector3) -> void:
	var d: float = at.distance_to(g.luke.global_position)
	if d > 90.0:
		return
	g.view.sound(id, -8.0 - d * 0.18)

# ray test against living peds; returns {"p": ped, "t": distance} or {}
func ray(origin: Vector3, dir: Vector3, max_t: float) -> Dictionary:
	var best := {}
	var best_t := max_t
	for p in list:
		if p["dead"]:
			continue
		var n: Node3D = p["node"]
		if not n.visible:
			continue
		var c: Vector3 = n.global_position + Vector3(0, 1.15, 0)
		var t: float = (c - origin).dot(dir)
		if t < 0.0 or t > best_t:
			continue
		if (origin + dir * t).distance_to(c) <= 0.55:
			best = {"p": p, "t": t}
			best_t = t
	return best

func blast(pos: Vector3, radius: float) -> void:
	for p in list:
		if p["dead"]:
			continue
		var n: Node3D = p["node"]
		if n.global_position.distance_to(pos) < radius:
			die(p, pos, "Pedestrian killed")
	alarm(pos, radius * 5.0)
