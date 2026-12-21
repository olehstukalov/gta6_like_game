shader_type spatial;
render_mode cull_disabled;
uniform sampler2D foliage : source_color, filter_linear_mipmap;
uniform sampler2D mask : filter_linear_mipmap;
void fragment(){
	vec2 uv = vec2(.31,.398)+UV*vec2(.326,.39);
	ALBEDO = texture(foliage,uv).rgb * vec3(1.35,1.8,1.2) * COLOR.rgb;
	ALPHA = texture(mask,uv).r;
	ALPHA_SCISSOR_THRESHOLD = .24;
	ROUGHNESS = .87;
	if(!FRONT_FACING) NORMAL = -NORMAL;
}
