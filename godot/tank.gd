class_name Tank
extends Car
# Fort Lucena battle tank: stealable, drivable (Car physics with heavy params), turret follows the camera, cannon on LMB.

var turret: Node3D
var barrel_tip: Node3D
var cannon_cd := 0.0

func setup(k: String) -> void:
	kind = "tank"
	data = {"width": 3.5, "length": 8.0, "driverSeat": [0.0, 2.1, -1.6], "wheelR": 0.5, "wheelbaseZ": [-2.5, 2.5], "spins": 0, "kw": 900.0, "mass": 42000.0, "top": 12.5}
	kw = 900.0
	mass = 42000.0
	top_ms = 12.5
	wheelbase = 5.0
	brake_decel = 6.0
	grip_mul = 1.0
	cdA = max(0.3, (0.85 * kw * 1000.0 / top_ms - 0.015 * mass * 9.81) / (0.6125 * top_ms * top_ms))
	chase_dist = 17.0
	model = Node3D.new()
	add_child(model)
	var col: Color = Color(0.41, 0.44, 0.30)
	var mat := StandardMaterial3D.new()
	mat.albedo_color = col
	mat.roughness = 0.75
	mat.metallic = 0.25
	paint_mats.append(mat)
	var dark := StandardMaterial3D.new()
	dark.albedo_color = Color(0.09, 0.09, 0.08)
	dark.roughness = 0.9
	# hull and tracks
	_b(model, Vector3(2.8, 1.0, 7.4), Vector3(0, 1.0, 0), mat)
	_b(model, Vector3(2.4, 0.5, 2.0), Vector3(0, 1.45, -3.0), mat, Vector3(0.35, 0, 0))
	for sx in [-1.0, 1.0]:
		_b(model, Vector3(0.85, 0.95, 8.0), Vector3(sx * 1.45, 0.6, 0), dark)
		_b(model, Vector3(1.0, 0.18, 8.2), Vector3(sx * 1.45, 1.1, 0), mat)
		for i in 7:
			var w := MeshInstance3D.new()
			var cm := CylinderMesh.new()
			cm.top_radius = 0.42
			cm.bottom_radius = 0.42
			cm.height = 0.2
			w.mesh = cm
			w.material_override = dark
			w.rotation = Vector3(0, 0, PI / 2.0)
			w.position = Vector3(sx * 1.45, 0.45, -3.3 + i * 1.1)
			model.add_child(w)
	# turret + barrel
	turret = Node3D.new()
	turret.position = Vector3(0, 1.6, 0.4)
	model.add_child(turret)
	var tm := MeshInstance3D.new()
	var sm := CylinderMesh.new()
	sm.top_radius = 1.0
	sm.bottom_radius = 1.35
	sm.height = 0.9
	tm.mesh = sm
	tm.material_override = mat
	tm.position = Vector3(0, 0.45, 0)
	turret.add_child(tm)
	_b(turret, Vector3(1.5, 0.7, 1.3), Vector3(0, 0.55, 1.0), mat)
	var br := MeshInstance3D.new()
	var bm := CylinderMesh.new()
	bm.top_radius = 0.1
	bm.bottom_radius = 0.13
	bm.height = 5.2
	br.mesh = bm
	br.material_override = dark
	br.rotation = Vector3(PI / 2.0, 0, 0)
	br.position = Vector3(0, 0.6, -3.1)
	turret.add_child(br)
	barrel_tip = Node3D.new()
	barrel_tip.position = Vector3(0, 0.6, -5.7)
	turret.add_child(barrel_tip)
	var cs := CollisionShape3D.new()
	var box := BoxShape3D.new()
	box.size = Vector3(3.4, 2.0, 7.8)
	cs.shape = box
	cs.position = Vector3(0, 1.2, 0)
	add_child(cs)
	_build_door()

func _b(parent: Node3D, size: Vector3, pos: Vector3, mat: Material, rot := Vector3.ZERO) -> void:
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size
	mi.mesh = b
	mi.position = pos
	mi.rotation = rot
	mi.material_override = mat
	parent.add_child(mi)

func set_spec(_a: float, _b2: float, _c: float, _d: float, _e: float) -> void:
	pass

func set_paint(_c: Color) -> void:
	pass

func aim_turret(world_yaw: float, dt: float) -> void:
	var target := wrapf(world_yaw - rotation.y, -PI, PI)
	turret.rotation.y = move_toward(turret.rotation.y, target, 1.2 * dt)
	cannon_cd = max(0.0, cannon_cd - dt)
