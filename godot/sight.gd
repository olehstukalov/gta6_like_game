extends Control

func _draw() -> void:
	var c := size*.5
	var radius := size.y*.44
	var ink := Color(.018,.021,.022,.96)
	draw_arc(c,radius+size.x*.5,0,TAU,256,ink,size.x,true)
	draw_arc(c,radius,0,TAU,180,Color("263033"),6,true)
	for axis in [Vector2.RIGHT, Vector2.DOWN]:
		for sign_value in [-1,1]:
			var v:Vector2 = axis * sign_value
			draw_line(c+v*4,c+v*radius,ink,1.25,true)
			draw_line(c+v*radius*.55,c+v*radius,ink,4,true)
			for i in range(1,6):
				var mid := c+v*i*radius*.087
				draw_line(mid-v.orthogonal()*4,mid+v.orthogonal()*4,ink,1,true)
	draw_circle(c,2,Color("ff5b34"))
