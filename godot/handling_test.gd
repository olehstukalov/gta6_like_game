extends SceneTree
# Run with ./run.sh --headless --script res://handling_test.gd
var failed := false

func _initialize() -> void:
	run.call_deferred()

func check(ok:bool, label:String, value:float) -> void:
	print(label,": ",snappedf(value,.01))
	if not ok:
		failed = true
		push_error(label)

func run() -> void:
	for rate in [60,120]:
		var dt:float = 1.0/rate
		var c := Car.new()
		root.add_child(c)
		c.set_physics_process(false)
		c.set_spec(520,1760,79.44,.62,42)
		c.driven = true
		var elapsed := 0.0
		while c.kmh()<100 and elapsed<8:
			c.advance_motion(dt,1,0,0,false)
			elapsed += dt
		check(elapsed<4.2 and elapsed>3.4,"0-100 km/h seconds",elapsed)
		c.vel = c.forward()*100/3.6
		var distance := 0.0
		for i in 4*rate:
			c.advance_motion(dt,0,1,0,false)
			distance += c.vel.length()*dt
			if c.kmh()<.01: break
		check(absf(distance-42)<.5,"100-0 km/h metres",distance)
		for i in rate: c.advance_motion(dt,0,1,0,false)
		check(c.vel.dot(c.forward())<0,"Reverse m/s",c.vel.dot(c.forward()))
		for i in rate: c.advance_motion(dt,1,0,0,false)
		check(c.vel.dot(c.forward())>0,"Forward after reversing m/s",c.vel.dot(c.forward()))
		c.driven = false
		for i in rate*2: c.advance_motion(dt,0,1,0,false)
		check(c.kmh()<.01,"Stopped AI km/h",c.kmh())
		for hand in [false,true]:
			c.vel = c.forward()*20
			c.steer = 0
			c.yaw_speed = 0
			for i in rate/2: c.advance_motion(dt,0,0,1,hand)
			var angle := rad_to_deg(c.vel.angle_to(c.forward()))
			check(angle<9 and angle>.5,"Handbrake slip degrees" if hand else "Corner slip degrees",angle)
		c.free()
	var a := Car.new()
	var b := Car.new()
	a.setup("charger")
	b.setup("hatch")
	root.add_child(a)
	root.add_child(b)
	a.position = Vector3(0,0,50)
	b.position = Vector3(0,0,45.35)
	a.vel = Vector3(0,0,-12)
	for i in 4: await physics_frame
	check(b.vel.z < -2 and a.vel.z > b.vel.z,"Hit hatchback forward speed",-b.vel.z)
	a.queue_free()
	b.queue_free()
	await process_frame
	quit(1 if failed else 0)
