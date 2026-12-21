class_name Deer
extends Node3D
# Low-poly deer: wanders, flees when shot at or when Luke gets close, dies from a clean shot.

const ROLES := {
	"doe": {"label": "Doe", "hp": 40.0, "flee": 11.0, "payout": 220, "antler": 0.0, "scale": 0.9},
	"young": {"label": "Young buck", "hp": 55.0, "flee": 12.0, "payout": 360, "antler": 0.55, "scale": 0.95},
	"mature": {"label": "Mature buck", "hp": 70.0, "flee": 12.0, "payout": 520, "antler": 1.0, "scale": 1.05},
	"trophy": {"label": "Trophy buck", "hp": 80.0, "flee": 13.0, "payout": 1100, "antler": 1.45, "scale": 1.15},
}

var role := "doe"
var hp := 40.0
var dead := false
var harvested := false
var zone_center := Vector2.ZERO
var zone_r := 80.0
var heading := 0.0
var speed := 0.0
var flee_t := 0.0
var wander_t := 0.0
var legs: Array[Node3D] = []
var phase := randf() * 6.28
var body: Node3D
var freeze := false

func setup(r: String, center: Vector2, radius: float) -> void:
	role = r
	hp = ROLES[r]["hp"]
	zone_center = center
	zone_r = radius
	heading = randf() * TAU
	_build()
	var a := randf() * TAU
	var d := sqrt(randf()) * radius * 0.85
	position = Vector3(center.x + cos(a) * d, 0.0, center.y + sin(a) * d)
	rotation.y = heading

func payout() -> int:
	return ROLES[role]["payout"]

func label() -> String:
	return ROLES[role]["label"]

func _mat(c: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = 0.9
	return m

func _mesh(parent: Node3D, mesh: Mesh, pos: Vector3, rot: Vector3, mat: Material) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.position = pos
	mi.rotation = rot
	mi.material_override = mat
	parent.add_child(mi)
	return mi

func _build() -> void:
	body = Node3D.new()
	add_child(body)
	body.scale = Vector3.ONE * ROLES[role]["scale"]
	var fur := _mat(Color(0.47, 0.32, 0.2) if role != "doe" else Color(0.55, 0.4, 0.26))
	var belly := _mat(Color(0.85, 0.78, 0.66))
	var dark := _mat(Color(0.12, 0.09, 0.07))
	var torso := CapsuleMesh.new()
	torso.radius = 0.3
	torso.height = 1.5
	_mesh(body, torso, Vector3(0, 1.05, 0), Vector3(PI / 2, 0, 0), fur)
	var neck := CapsuleMesh.new()
	neck.radius = 0.12
	neck.height = 0.7
	_mesh(body, neck, Vector3(0, 1.45, -0.7), Vector3(-0.7, 0, 0), fur)
	var head := SphereMesh.new()
	head.radius = 0.15
	head.height = 0.36
	_mesh(body, head, Vector3(0, 1.72, -0.98), Vector3.ZERO, fur)
	var snout := BoxMesh.new()
	snout.size = Vector3(0.1, 0.1, 0.2)
	_mesh(body, snout, Vector3(0, 1.66, -1.14), Vector3.ZERO, dark)
	var tail := SphereMesh.new()
	tail.radius = 0.08
	tail.height = 0.16
	_mesh(body, tail, Vector3(0, 1.15, 0.78), Vector3.ZERO, belly)
	var leg_mesh := CylinderMesh.new()
	leg_mesh.top_radius = 0.05
	leg_mesh.bottom_radius = 0.035
	leg_mesh.height = 0.78
	for lx in [-0.16, 0.16]:
		for lz in [-0.5, 0.5]:
			var pivot := Node3D.new()
			pivot.position = Vector3(lx, 0.78, lz)
			body.add_child(pivot)
			_mesh(pivot, leg_mesh, Vector3(0, -0.39, 0), Vector3.ZERO, fur)
			legs.append(pivot)
	var ear := BoxMesh.new()
	ear.size = Vector3(0.1, 0.02, 0.16)
	for s in [-1.0, 1.0]:
		_mesh(body, ear, Vector3(s * 0.14, 1.85, -0.95), Vector3(0, 0, s * 0.5), fur)
	var an: float = ROLES[role]["antler"]
	if an > 0.0:
		var horn := CylinderMesh.new()
		horn.top_radius = 0.012
		horn.bottom_radius = 0.022
		horn.height = 0.5 * an
		var bone := _mat(Color(0.8, 0.74, 0.6))
		for s in [-1.0, 1.0]:
			_mesh(body, horn, Vector3(s * 0.12, 1.98 + 0.12 * an, -0.95), Vector3(0.3, 0, s * 0.45), bone)
			if an > 0.9:
				_mesh(body, horn, Vector3(s * 0.22, 2.0 + 0.2 * an, -1.0), Vector3(-0.4, 0, s * 0.9), bone)

func hit_center() -> Vector3:
	return global_position + Vector3(0, 1.1 * ROLES[role]["scale"], 0)

func hit_radius() -> float:
	return 0.75 * ROLES[role]["scale"]

func damage(amount: float) -> bool:
	if dead:
		return false
	hp -= amount
	flee_t = 12.0
	if hp <= 0.0:
		dead = true
		var tw := create_tween()
		tw.tween_property(self, "rotation:z", PI / 2.0, 0.35)
		tw.parallel().tween_property(self, "position:y", 0.28, 0.35)
		for l in legs:
			l.rotation.x = 0.4
		return true
	return false

func spook(from: Vector3, secs := 10.0) -> void:
	if dead:
		return
	flee_t = max(flee_t, secs)
	var away := global_position - from
	heading = atan2(-away.x, -away.z) + PI
	heading = atan2(away.x, away.z)

var return_t := 120.0

func repopulate() -> void:
	position.y = 0.0
	dead = false
	harvested = false
	visible = true
	rotation.z = 0
	hp = ROLES[role].hp
	return_t = 120
	flee_t = 0
	speed = 0
	wander_t = 0

func tick(dt: float, luke_pos: Vector3, approach:float, driving:bool) -> void:
	if dead or freeze:
		return
	var to_luke := luke_pos - global_position
	to_luke.y = 0.0
	var dist := to_luke.length()
	var earshot := 9.0 if approach < 2 else (36.0 if approach > 5 else 22.0)
	if driving: earshot = 55.0
	if dist < earshot and flee_t <= 0.0 and (dist<6 or randf() < 1.0-exp(-1.6*dt)):
		spook(luke_pos, 6.0)
	if flee_t > 0.0:
		flee_t -= dt
		speed = lerp(speed, float(ROLES[role]["flee"]), min(1.0, 4.0 * dt))
		var away := -to_luke
		if dist < 60.0 and away.length() > 0.1:
			heading = lerp_angle(heading, atan2(away.x, away.z), min(1.0, 3.0 * dt))
	else:
		wander_t -= dt
		if wander_t <= 0.0:
			wander_t = randf_range(2.5, 7.0)
			heading += randf_range(-1.2, 1.2)
			speed = 0.0 if randf() < 0.4 else 1.2
		speed = lerp(speed, speed, 1.0)
	# keep inside the zone
	var off := Vector2(global_position.x, global_position.z) - zone_center
	if off.length() > zone_r:
		heading = lerp_angle(heading, atan2(-off.x, -off.y), min(1.0, 2.5 * dt))
	var dir := Vector3(sin(heading), 0, cos(heading))
	global_position += dir * speed * dt
	rotation.y = lerp_angle(rotation.y, heading + PI, min(1.0, 6.0 * dt))
	phase += speed * dt * 2.4
	for i in legs.size():
		legs[i].rotation.x = sin(phase + (0.0 if i % 3 == 0 else PI)) * clamp(speed / 6.0, 0.0, 1.0) * 0.8
