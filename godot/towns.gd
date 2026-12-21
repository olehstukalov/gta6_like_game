class_name Towns
extends Node3D
# Six towns around the island, joined to Costa Lucena by highways. Roads are registered with Car.all_roads so
# traffic and police use them like the city's own.

var g
const TOWNS := [
	{"name": "Puerto Alba", "x": 50.0, "z": -700.0, "hue": 0.08},
	{"name": "San Marcos", "x": -1000.0, "z": 180.0, "hue": 0.12},
	{"name": "Monte Rey", "x": 1000.0, "z": 380.0, "hue": 0.02},
	{"name": "Villa Verde", "x": 1000.0, "z": 900.0, "hue": 0.3},
	{"name": "Costa Brava", "x": 1000.0, "z": -600.0, "hue": 0.55},
	{"name": "Pinar", "x": -1000.0, "z": -600.0, "hue": 0.33},
]
# Highways as road dicts: axis 'x' = runs along z at x=at, axis 'z' = runs along x at z=at
const HIGHWAYS := [
	{"axis": "x", "at": 50.0, "from": -700.0, "to": -120.0},
	{"axis": "z", "at": 180.0, "from": -1000.0, "to": -450.0},
	{"axis": "z", "at": 380.0, "from": 450.0, "to": 1000.0},
	{"axis": "x", "at": 1000.0, "from": 380.0, "to": 900.0},
	{"axis": "z", "at": -20.0, "from": 450.0, "to": 1000.0},
	{"axis": "x", "at": 1000.0, "from": -600.0, "to": -20.0},
	{"axis": "z", "at": -20.0, "from": -1000.0, "to": -450.0},
	{"axis": "x", "at": -1000.0, "from": -600.0, "to": 180.0},
]

var rng := RandomNumberGenerator.new()
var town_cars: Array = []

func build(main) -> void:
	g = main
	name = "Towns"
	rng.seed = 777
	# the wider island
	_slab(Vector3(7000, 0.1, 5600), Vector3(0, -0.12, 150), Color(0.30, 0.42, 0.22), false)
	for h in HIGHWAYS:
		_road(h, 14.0)
		Car.all_roads.append(h)
	for t in TOWNS:
		_town(t)
	for t in TOWNS:
		_town_traffic(t)

func _slab(size: Vector3, pos: Vector3, col: Color, collide: bool, rough := 0.9) -> void:
	var mi := MeshInstance3D.new()
	var b := BoxMesh.new()
	b.size = size
	mi.mesh = b
	mi.position = pos
	var m := StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = rough
	mi.material_override = m
	add_child(mi)
	if collide:
		var sb := StaticBody3D.new()
		var cs := CollisionShape3D.new()
		var s := BoxShape3D.new()
		s.size = size
		cs.shape = s
		sb.position = pos
		sb.add_child(cs)
		add_child(sb)

func _road(r: Dictionary, w: float) -> void:
	var len: float = float(r["to"]) - float(r["from"])
	var mid: float = (float(r["to"]) + float(r["from"])) / 2.0
	var asphalt := Color(0.14, 0.14, 0.15)
	var paint := Color(0.9, 0.78, 0.2)
	if r["axis"] == "x":
		_slab(Vector3(w, 0.1, len), Vector3(r["at"], 0.02, mid), asphalt, false)
		_slab(Vector3(0.25, 0.11, len), Vector3(r["at"], 0.03, mid), paint, false)
	else:
		_slab(Vector3(len, 0.1, w), Vector3(mid, 0.02, r["at"]), asphalt, false)
		_slab(Vector3(len, 0.11, 0.25), Vector3(mid, 0.03, r["at"]), paint, false)

func _town(t: Dictionary) -> void:
	var cx: float = t["x"]
	var cz: float = t["z"]
	var rs: Array = []
	for o in [-60.0, 0.0, 60.0]:
		var ra := {"axis": "x", "at": cx + o, "from": cz - 90.0, "to": cz + 90.0}
		var rb := {"axis": "z", "at": cz + o, "from": cx - 90.0, "to": cx + 90.0}
		rs.append(ra)
		rs.append(rb)
	for r in rs:
		_road(r, 12.0)
		Car.all_roads.append(r)
	# blocks between the streets
	for bx in [-1, 0, 1]:
		for bz in [-1, 0, 1]:
			var ox: float = cx + bx * 60.0
			var oz: float = cz + bz * 60.0
			if bx == 0 and bz == 0:
				_plaza(ox, oz, t)
				continue
			_block(ox + 30.0 * (1 if bx >= 0 else -1) * 0.0, oz, t, bx, bz)
	# outer ring of blocks beyond the grid edge
	for k in [-1, 1]:
		_block(cx + k * 120.0, cz, t, 2 * k, 0)
		_block(cx, cz + k * 120.0, t, 0, 2 * k)
	var lab := Label3D.new()
	lab.text = String(t["name"]).to_upper()
	lab.font_size = 360
	lab.pixel_size = 0.04
	lab.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	lab.position = Vector3(cx, 48.0, cz)
	lab.modulate = Color(1, 0.95, 0.8)
	lab.outline_size = 36
	add_child(lab)

func _plaza(x: float, z: float, t: Dictionary) -> void:
	_slab(Vector3(40, 0.12, 40), Vector3(x, 0.03, z), Color(0.6, 0.58, 0.52), false)
	var f := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 4.0
	cm.bottom_radius = 5.0
	cm.height = 1.0
	f.mesh = cm
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(0.5, 0.55, 0.6)
	f.material_override = m
	f.position = Vector3(x, 0.5, z)
	add_child(f)

func _block(x: float, z: float, t: Dictionary, bx: int, bz: int) -> void:
	# 2x2 lots in a 40x40 area, some left as green
	for i in 2:
		for j in 2:
			if rng.randf() < 0.15:
				continue
			var w := rng.randf_range(12.0, 17.0)
			var d := rng.randf_range(12.0, 17.0)
			var h := rng.randf_range(6.0, 12.0) if (abs(bx) + abs(bz)) > 1 else rng.randf_range(8.0, 24.0)
			var px: float = x + (i - 0.5) * 20.0
			var pz: float = z + (j - 0.5) * 20.0
			var col := Color.from_hsv(fmod(float(t["hue"]) + rng.randf_range(-0.04, 0.04), 1.0), rng.randf_range(0.1, 0.4), rng.randf_range(0.6, 0.9))
			_slab(Vector3(w, h, d), Vector3(px, h / 2.0, pz), col, true, 0.8)
			_slab(Vector3(w + 0.6, 0.5, d + 0.6), Vector3(px, h + 0.25, pz), Color(0.35, 0.3, 0.3), false)

func _town_traffic(t: Dictionary) -> void:
	var cx: float = t["x"]
	var cz: float = t["z"]
	for i in 3:
		var along := rng.randf_range(-70.0, 70.0)
		var c := Car.new()
		var kinds: Array = g.TRAFFIC_KINDS
		c.name = "%sCar%d" % [String(t["name"]).replace(" ", ""), i]
		c.setup(kinds[rng.randi() % kinds.size()])
		c.ai = true
		c.road_dir = 1.0 if rng.randf() < 0.5 else -1.0
		c.ai_speed = rng.randf_range(10.0, 14.0)
		var off := -60.0 if i == 0 else (60.0 if i == 1 else 0.0)
		var r := {"axis": "z", "at": cz + off, "from": cx - 90.0, "to": cx + 90.0}
		for rr in Car.all_roads:
			if rr["axis"] == "z" and absf(float(rr["at"]) - (cz + off)) < 0.1 and float(rr["from"]) == cx - 90.0:
				r = rr
				break
		c.road = r
		var z: float = float(r["at"]) + (c.lane if c.road_dir > 0.0 else -c.lane)
		c.position = Vector3(cx + along, 0.0, z)
		c.rotation.y = -PI / 2.0 if c.road_dir > 0.0 else PI / 2.0
		g.add_child(c)
		var d: Node3D = g._make_human(Color.from_hsv(rng.randf(), 0.5, 0.7), true)
		var seat: Array = c.data["driverSeat"]
		d.position = Vector3(seat[0], seat[1] - 0.75, seat[2])
		c.add_child(d)
		c.driver = d
		g.traffic.append(c)
