class_name Marque
extends RefCounted
# Procedural bodies for the new marques (Kestrel, Lumen, Arden, Nox). Art direction: art/marques/MARQUES.md.

const SPECS := {
	"kestrel": {"label": "Kestrel long sports sedan", "L": 5.1, "W": 1.9, "wb": 3.3, "bodyH": 0.62, "cabH": 0.5, "cabL": 2.3, "cabZ": 0.25, "hood": 1.5, "color": 0x277B91, "kw": 250, "mass": 1750, "top": 250, "price": 78000, "grip": 0.7, "brake100": 40, "role": "Four-door sports sedan, long hood, quick and comfortable"},
	"lumen": {"label": "Lumen electric hatch", "L": 4.2, "W": 1.85, "wb": 2.8, "bodyH": 0.6, "cabH": 0.72, "cabL": 2.6, "cabZ": 0.35, "hood": 0.9, "color": 0x9DDDD1, "kw": 160, "mass": 1900, "top": 180, "price": 52000, "grip": 0.66, "brake100": 40, "role": "Silent electric hatch, instant torque"},
	"arden": {"label": "Arden luxury coupe", "L": 4.9, "W": 1.95, "wb": 3.0, "bodyH": 0.6, "cabH": 0.45, "cabL": 1.9, "cabZ": 0.55, "hood": 1.9, "color": 0xB383AD, "kw": 300, "mass": 1700, "top": 260, "price": 95000, "grip": 0.72, "brake100": 39, "role": "Long-hood grand tourer with a pillarless cabin"},
	"nox": {"label": "Nox mid-engine supercar", "L": 4.6, "W": 2.0, "wb": 2.7, "bodyH": 0.5, "cabH": 0.42, "cabL": 1.6, "cabZ": -0.15, "hood": 1.2, "color": 0xFF6942, "kw": 560, "mass": 1350, "top": 320, "price": 240000, "grip": 0.85, "brake100": 35, "role": "Mid-engine supercar, the fastest car on the island"},
}

static func has(k: String) -> bool:
	return SPECS.has(k)

static func data(k: String) -> Dictionary:
	var s: Dictionary = SPECS[k]
	var wr := 0.34
	return {"kind": k, "length": s["L"], "width": s["W"], "wheelR": wr, "wheelbaseZ": [-s["wb"] / 2.0, s["wb"] / 2.0],
		"driverSeat": [-0.4, s["bodyH"] + 0.38, float(s["cabZ"]) + 0.1], "spins": 4, "kw": s["kw"], "mass": s["mass"], "top": float(s["top"]) / 3.6}

static func _box(parent: Node3D, size: Vector3, pos: Vector3, mat: Material, rot := Vector3.ZERO) -> void:
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size
	mi.mesh = b
	mi.position = pos
	mi.rotation = rot
	mi.material_override = mat
	parent.add_child(mi)

static func build(k: String, paint_out: Array, spins_out: Array, pivots_out: Array) -> Node3D:
	var s: Dictionary = SPECS[k]
	var L: float = s["L"]
	var W: float = s["W"]
	var bh: float = s["bodyH"]
	var ch: float = s["cabH"]
	var cl: float = s["cabL"]
	var cz: float = s["cabZ"]
	var wb: float = s["wb"]
	var root := Node3D.new()
	var body := StandardMaterial3D.new()
	body.albedo_color = Color.hex((int(s["color"]) << 8) | 0xff)
	body.metallic = 0.7
	body.roughness = 0.22
	paint_out.append(body)
	var glass := StandardMaterial3D.new()
	glass.albedo_color = Color(0.05, 0.08, 0.1)
	glass.metallic = 0.9
	glass.roughness = 0.04
	var dark := StandardMaterial3D.new()
	dark.albedo_color = Color(0.03, 0.03, 0.035)
	dark.roughness = 0.8
	var chrome := StandardMaterial3D.new()
	chrome.albedo_color = Color(0.8, 0.8, 0.84)
	chrome.metallic = 1.0
	chrome.roughness = 0.15
	var ground := 0.2
	# lower body (slightly narrower nose and tail via two wedges)
	_box(root, Vector3(W, bh - ground, L * 0.92), Vector3(0, ground + (bh - ground) / 2.0, 0), body)
	_box(root, Vector3(W * 0.9, 0.22, 0.8), Vector3(0, bh - 0.02, -L / 2.0 + 0.9), body, Vector3(0.18, 0, 0))   # hood slope
	_box(root, Vector3(W * 0.9, 0.2, 0.8), Vector3(0, bh - 0.02, L / 2.0 - 0.8), body, Vector3(-0.12, 0, 0))
	# cabin
	var cab_y := bh + ch / 2.0
	_box(root, Vector3(W * 0.84, ch, cl), Vector3(0, cab_y, cz), glass)
	# roof
	_box(root, Vector3(W * 0.8, 0.07, cl * 0.62), Vector3(0, bh + ch + 0.03, cz + 0.05), body)
	# sloped windshield / rear glass
	_box(root, Vector3(W * 0.82, 0.05, ch * 1.25), Vector3(0, bh + ch * 0.5, cz - cl / 2.0 - ch * 0.35), glass, Vector3(-0.85, 0, 0))
	var rear_slope := 0.9 if k != "lumen" else 0.3
	_box(root, Vector3(W * 0.82, 0.05, ch * 1.2), Vector3(0, bh + ch * 0.5, cz + cl / 2.0 + ch * 0.3), glass, Vector3(rear_slope, 0, 0))
	# pillars (arden is pillarless: skip)
	if k != "arden":
		for sx in [-1.0, 1.0]:
			_box(root, Vector3(0.06, ch, 0.09), Vector3(sx * W * 0.42, cab_y, cz), body)
	# lights
	var head := StandardMaterial3D.new()
	head.albedo_color = Color(1, 1, 0.9)
	head.emission_enabled = true
	head.emission = Color(1, 0.95, 0.8)
	head.emission_energy_multiplier = 1.4
	var tail := StandardMaterial3D.new()
	tail.albedo_color = Color(0.9, 0.05, 0.05)
	tail.emission_enabled = true
	tail.emission = Color(1, 0.05, 0.05)
	tail.emission_energy_multiplier = 1.2
	var hw := W * (0.42 if k != "nox" else 0.45)
	for sx in [-1.0, 1.0]:
		_box(root, Vector3(0.45 if k != "nox" else 0.5, 0.07, 0.05), Vector3(sx * hw * 0.8, bh - 0.08, -L * 0.46), head)
		_box(root, Vector3(0.5, 0.08, 0.05), Vector3(sx * hw * 0.8, bh - 0.1, L * 0.46), tail)
	# marque details
	match k:
		"kestrel":
			for sx in [-1.0, 1.0]:
				_box(root, Vector3(0.03, 0.04, 0.2), Vector3(sx * (W / 2.0 + 0.01), bh - 0.1, cz - 0.1), chrome)
				_box(root, Vector3(0.03, 0.04, 0.2), Vector3(sx * (W / 2.0 + 0.01), bh - 0.1, cz + 0.9), chrome)
		"lumen":
			_box(root, Vector3(W * 0.7, 0.06, 0.1), Vector3(0, bh + ch + 0.08, cz + cl * 0.35), body)    # roof lip
		"arden":
			_box(root, Vector3(0.04, 0.03, L * 0.5), Vector3(-W / 2.0 - 0.005, bh - 0.12, 0.0), chrome)
			_box(root, Vector3(0.04, 0.03, L * 0.5), Vector3(W / 2.0 + 0.005, bh - 0.12, 0.0), chrome)
		"nox":
			for sx in [-1.0, 1.0]:
				_box(root, Vector3(0.08, 0.26, 0.8), Vector3(sx * (W / 2.0 + 0.005), bh * 0.7, 0.9), dark)   # side intake
			_box(root, Vector3(W * 0.7, 0.1, 1.1), Vector3(0, bh + 0.08, cz + cl / 2.0 + 0.5), dark)          # engine deck
			_box(root, Vector3(W * 0.9, 0.05, 0.3), Vector3(0, bh + 0.28, L / 2.0 - 0.15), body)               # wing
	# wheels
	var tyre := StandardMaterial3D.new()
	tyre.albedo_color = Color(0.04, 0.04, 0.045)
	tyre.roughness = 0.9
	var rim := StandardMaterial3D.new()
	rim.albedo_color = Color(0.7, 0.7, 0.74)
	rim.metallic = 1.0
	rim.roughness = 0.25
	var wr := 0.34
	var wz := [-wb / 2.0, wb / 2.0]
	for fi in 2:
		for sx in [-1.0, 1.0]:
			var piv := Node3D.new()
			piv.position = Vector3(sx * (W / 2.0 - 0.14), wr, wz[fi])
			root.add_child(piv)
			if fi == 0:
				pivots_out.append(piv)
			var sp := Node3D.new()
			piv.add_child(sp)
			spins_out.append(sp)
			var t := MeshInstance3D.new()
			var cm := CylinderMesh.new()
			cm.top_radius = wr
			cm.bottom_radius = wr
			cm.height = 0.26
			t.mesh = cm
			t.rotation = Vector3(0, 0, PI / 2.0)
			t.material_override = tyre
			sp.add_child(t)
			var r := MeshInstance3D.new()
			var rm := CylinderMesh.new()
			rm.top_radius = wr * 0.62
			rm.bottom_radius = wr * 0.62
			rm.height = 0.28
			r.mesh = rm
			r.rotation = Vector3(0, 0, PI / 2.0)
			r.material_override = rim
			sp.add_child(r)
			_box(sp, Vector3(0.3, 0.08, 0.5), Vector3(0, 0, 0), rim)
	return root
