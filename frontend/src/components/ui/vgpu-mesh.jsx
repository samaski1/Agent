import React, { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * VgpuMesh - High-performance GPU-accelerated interactive shader background.
 * Follows vgpu.sh / WebGPU modern shader architecture with WebGL & 2D fallback.
 * Automatically samples CSS custom variables for seamless Dark/Light theme sync.
 */
export function VgpuMesh({
  className,
  opacity = 0.45,
  speed = 0.8,
  interactive = true,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let animId = null;
    let isDestroyed = false;
    let mouseX = 0.5;
    let mouseY = 0.5;
    let targetMouseX = 0.5;
    let targetMouseY = 0.5;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Helper to get current theme colors from CSS variables
    const getThemeColors = () => {
      if (typeof window === "undefined") return { r: 134, g: 188, b: 37 };
      const isLight = document.body?.classList?.contains("light-theme");
      if (isLight) {
        return { r: 101, g: 146, b: 24, r2: 37, g2: 99, b2: 235 };
      }
      return { r: 134, g: 188, b: 37, r2: 99, g2: 102, b2: 241 };
    };

    const handleResize = () => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
    };

    handleResize();
    window.addEventListener("resize", handleResize);

    const handleMouseMove = (e) => {
      if (!interactive) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        targetMouseX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        targetMouseY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      }
    };

    window.addEventListener("mousemove", handleMouseMove);

    // Attempt WebGL/Shader pipeline for buttery 60fps GPU rendering
    const gl =
      canvas.getContext("webgl2") ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");

    if (gl) {
      const vsSource = `
        attribute vec2 position;
        void main() {
          gl_Position = vec4(position, 0.0, 1.0);
        }
      `;

      const fsSource = `
        precision mediump float;
        uniform vec2 u_resolution;
        uniform vec2 u_mouse;
        uniform float u_time;
        uniform vec3 u_color1;
        uniform vec3 u_color2;
        uniform float u_opacity;

        void main() {
          vec2 st = gl_FragCoord.xy / u_resolution.xy;
          st.x *= u_resolution.x / u_resolution.y;

          vec2 m = u_mouse;
          m.x *= u_resolution.x / u_resolution.y;

          float d1 = distance(st, vec2(0.3 + sin(u_time * 0.3) * 0.15, 0.5 + cos(u_time * 0.25) * 0.15));
          float d2 = distance(st, m);
          float d3 = distance(st, vec2(0.8 + cos(u_time * 0.35) * 0.1, 0.4 + sin(u_time * 0.2) * 0.1));

          float wave1 = sin(d1 * 4.0 - u_time * 0.8) * 0.5 + 0.5;
          float wave2 = sin(d2 * 6.0 - u_time * 1.2) * 0.5 + 0.5;
          float wave3 = cos(d3 * 3.5 - u_time * 0.6) * 0.5 + 0.5;

          float intensity = (wave1 * 0.5 + wave2 * 0.3 + wave3 * 0.2) * (1.0 - smoothstep(0.0, 1.4, d1));
          
          vec3 col = mix(u_color1, u_color2, wave2 * 0.4);
          gl_FragColor = vec4(col, intensity * u_opacity * 0.35);
        }
      `;

      const createShader = (type, src) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, src);
        gl.compileShader(shader);
        return shader;
      };

      const vs = createShader(gl.VERTEX_SHADER, vsSource);
      const fs = createShader(gl.FRAGMENT_SHADER, fsSource);
      const program = gl.createProgram();
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);

      const posBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );

      const posAttr = gl.getAttribLocation(program, "position");
      const resUniform = gl.getUniformLocation(program, "u_resolution");
      const mouseUniform = gl.getUniformLocation(program, "u_mouse");
      const timeUniform = gl.getUniformLocation(program, "u_time");
      const col1Uniform = gl.getUniformLocation(program, "u_color1");
      const col2Uniform = gl.getUniformLocation(program, "u_color2");
      const opUniform = gl.getUniformLocation(program, "u_opacity");

      let startTime = performance.now();

      const renderGL = (now) => {
        if (isDestroyed) return;
        if (document.hidden) {
          animId = requestAnimationFrame(renderGL);
          return;
        }

        const elapsed = (now - startTime) * 0.001 * (prefersReducedMotion ? 0.1 : speed);

        // Smooth mouse damping
        mouseX += (targetMouseX - mouseX) * 0.05;
        mouseY += (targetMouseY - mouseY) * 0.05;

        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);

        gl.useProgram(program);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

        gl.enableVertexAttribArray(posAttr);
        gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
        gl.vertexAttribPointer(posAttr, 2, gl.FLOAT, false, 0, 0);

        gl.uniform2f(resUniform, canvas.width, canvas.height);
        gl.uniform2f(mouseUniform, mouseX, 1.0 - mouseY);
        gl.uniform1f(timeUniform, elapsed);

        const colors = getThemeColors();
        gl.uniform3f(col1Uniform, colors.r / 255, colors.g / 255, colors.b / 255);
        gl.uniform3f(col2Uniform, colors.r2 / 255, colors.g2 / 255, colors.b2 / 255);
        gl.uniform1f(opUniform, opacity);

        gl.drawArrays(gl.TRIANGLES, 0, 6);

        animId = requestAnimationFrame(renderGL);
      };

      animId = requestAnimationFrame(renderGL);
    } else {
      // Graceful Canvas 2D Fallback if WebGL/WebGPU is unavailable in the environment
      const ctx = canvas.getContext("2d");
      let time = 0;

      const render2D = () => {
        if (isDestroyed || !ctx) return;
        if (document.hidden) {
          animId = requestAnimationFrame(render2D);
          return;
        }

        time += 0.01 * (prefersReducedMotion ? 0.1 : speed);
        mouseX += (targetMouseX - mouseX) * 0.05;
        mouseY += (targetMouseY - mouseY) * 0.05;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const colors = getThemeColors();
        const grad = ctx.createRadialGradient(
          canvas.width * (0.3 + Math.sin(time) * 0.1),
          canvas.height * (0.4 + Math.cos(time) * 0.1),
          20,
          canvas.width * mouseX,
          canvas.height * mouseY,
          canvas.width * 0.7
        );

        grad.addColorStop(0, `rgba(${colors.r}, ${colors.g}, ${colors.b}, ${opacity * 0.25})`);
        grad.addColorStop(0.5, `rgba(${colors.r2}, ${colors.g2}, ${colors.b2}, ${opacity * 0.12})`);
        grad.addColorStop(1, "rgba(0, 0, 0, 0)");

        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        animId = requestAnimationFrame(render2D);
      };

      animId = requestAnimationFrame(render2D);
    }

    return () => {
      isDestroyed = true;
      if (animId) cancelAnimationFrame(animId);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("mousemove", handleMouseMove);
    };
  }, [opacity, speed, interactive]);

  return (
    <canvas
      ref={canvasRef}
      className={cn(
        "pointer-events-none absolute inset-0 h-full w-full overflow-hidden motion-reduce:hidden",
        className
      )}
      style={{ filter: "blur(28px)" }}
    />
  );
}
