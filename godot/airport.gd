class_name Airport
extends Node3D
# Lucena International: runway, apron, terminal, hangars, tower, a military section and parked aircraft with pilots.
# Also spawns Fort Lucena's tanks and helicopter.

var g   # main
var aircraft: Array = []
var tanks: Array = []

const RUNWAY_Z := 170.0
const RX0 := 700.0
const RX1 := 1450.0

func build(main) -> void:
	g = main
	name = "Airport"
	_ground()
	_buildings()
	_aircraft()
	_fort()

func _slab(size: Vector3, pos: Vector3, col: Color, collide := false, rough := 0.9) -> MeshInstance3D:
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
	return mi

func _ground() -> void:
	_slab(Vector3(1200, 0.1, 500), Vector3(1100, -0.04, 130), Color(0.30, 0.42, 0.22))        # grass
	_slab(Vector3(RX1 - RX0, 0.12, 44), Vector3((RX0 + RX1) / 2.0, 0.02, RUNWAY_Z), Color(0.16, 0.16, 0.17))   # runway
	_slab(Vector3(RX1 - RX0, 0.13, 44 + 0.0), Vector3((RX0 + RX1) / 2.0, 0.015, RUNWAY_Z), Color(0.16, 0.16, 0.17))
	# centre line dashes
	var x := RX0 + 30.0
	while x < RX1 - 30.0:
		_slab(Vector3(18, 0.14, 0.8), Vector3(x, 0.03, RUNWAY_Z), Color(0.95, 0.95, 0.92))
		x += 36.0
	# threshold bars
	for end_x in [RX0 + 8.0, RX1 - 8.0]:
		for i in 6:
			_slab(Vector3(14, 0.14, 1.5), Vector3(end_x, 0.03, RUNWAY_Z - 15.0 + i * 6.0), Color(0.95, 0.95, 0.92))
	# apron and taxi link south of the runway
	_slab(Vector3(760, 0.12, 80), Vector3(1080, 0.02, 232), Color(0.22, 0.22, 0.24))
	# service road to the city
	_slab(Vector3(RX0 - 480.0, 0.1, 12), Vector3((RX0 + 480.0) / 2.0, 0.02, 235), Color(0.12, 0.12, 0.13))
	_slab(Vector3(RX0 - 480.0, 0.11, 0.3), Vector3((RX0 + 480.0) / 2.0, 0.03, 235), Color(0.9, 0.8, 0.2))
	# the city ground ends at the edge of town; give the way out a floor
	_slab(Vector3(260, 0.1, 400), Vector3(600, -0.04, 200), Color(0.30, 0.42, 0.22))

func _buildings() -> void:
	_slab(Vector3(170, 16, 30), Vector3(880, 8, 290), Color(0.78, 0.8, 0.84), true, 0.4)      # terminal
	_slab(Vector3(170, 1, 31), Vector3(880, 16.4, 290), Color(0.3, 0.33, 0.38))
	_slab(Vector3(160, 5, 0.4), Vector3(880, 3.5, 274.7), Color(0.12, 0.25, 0.35), false, 0.05)  # glass band
	_slab(Vector3(7, 44, 7), Vector3(1010, 22, 290), Color(0.7, 0.7, 0.72), true)              # tower
	_slab(Vector3(14, 6, 14), Vector3(1010, 46, 290), Color(0.12, 0.25, 0.35), true, 0.05)
	for hx in [1110.0, 1190.0]:
		_slab(Vector3(60, 20, 44), Vector3(hx, 10, 298), Color(0.55, 0.57, 0.6), true)         # hangars
	# military section: hardened hangar + fence posts + sign
	_slab(Vector3(70, 14, 40), Vector3(1330, 7, 298), Color(0.32, 0.36, 0.26), true)
	_slab(Vector3(2, 6, 6), Vector3(1250, 3, 256), Color(0.7, 0.1, 0.1))

func _mk_pilot(c: Color) -> Node3D:
	return g._make_human(c, true)

func _park(type: String, x: float, z: float, yaw: float, hue: float) -> Aircraft:
	var a := Aircraft.new()
	a.name = "%s_%d" % [type, aircraft.size()]
	a.setup(type)
	a.ai = true
	a.rotation.y = yaw
	a.yaw_a = yaw
	a.position = Vector3(x, 0.05, z)
	g.add_child(a)
	var pilot: Node3D = _mk_pilot(Color.from_hsv(hue, 0.5, 0.65))
	var seat: Array = a.cfg["seat"]
	pilot.position = Vector3(seat[0], seat[1] - 0.75, seat[2])
	a.add_child(pilot)
	a.driver = pilot
	a.exploded.connect(g._on_car_exploded, CONNECT_ONE_SHOT)
	aircraft.append(a)
	return a

func _aircraft() -> void:
	var east := -PI / 2.0     # nose along +x
	# every aircraft gets its own taxi lane so nothing is blocked by the plane in front
	_park("airliner", 860, 170, east, 0.55)
	_park("airliner", 790, 232, east, 0.1)
	_park("light", 940, 197, east, 0.2)
	_park("light", 940, 268.5, east, 0.3)
	for i in 2:
		_park("heli", 1050 + i * 24, 255, east, 0.7)
	# military section
	_park("jet", 1260, 255, east, 0.3)
	_park("jet", 1300, 255, east, 0.35)
	_park("heli", 1345, 255, east, 0.4)
	# scenery in the air: an airliner and a jet circling the airfield
	var al := _park("airliner", 1000, 120, east, 0.9)
	_orbit(al, Vector3(1100, 0, 170), 650.0, 1.0, 330.0, 0.0)
	var jt := _park("jet", 1000, 120, east, 0.95)
	_orbit(jt, Vector3(1000, 0, 100), 900.0, -1.0, 420.0, 2.0)
	var lp := _park("light", 1000, 120, east, 0.6)
	_orbit(lp, Vector3(800, 0, 80), 350.0, 1.0, 160.0, 4.0)

func _orbit(a: Aircraft, c: Vector3, r: float, dir: float, alt: float, phase: float) -> void:
	a.parked = false
	a.on_ground = false
	a.orbit_c = c
	a.orbit_r = r
	a.orbit_dir = dir
	a.alt = alt
	a.orbit_a = phase
	a.position = c + Vector3(cos(phase), 0, sin(phase)) * r
	a.position.y = alt

func _fort() -> void:
	# Fort Lucena block centre
	var cx := 300.0
	var cz := -70.0
	var spots := [Vector2(-16, -3), Vector2(-25, -4), Vector2(17, -4), Vector2(26, -16)]
	for s in spots:
		var t := Tank.new()
		t.name = "Tank%d" % tanks.size()
		t.setup("tank")
		t.position = Vector3(cx + s.x, 0.05, cz + s.y)
		t.rotation.y = PI
		t.ai = false
		g.add_child(t)
		var crew: Node3D = _mk_pilot(Color(0.35, 0.4, 0.28))
		var seat: Array = t.data["driverSeat"]
		crew.position = Vector3(seat[0], seat[1] - 1.0, seat[2])
		t.add_child(crew)
		t.driver = crew
		t.exploded.connect(g._on_car_exploded, CONNECT_ONE_SHOT)
		tanks.append(t)
	var h := _park("heli", cx + 22, cz + 15, 0.0, 0.45)
	h.name = "FortHeli"
