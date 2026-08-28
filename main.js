/* ========================================
   NEXUS — Immersive 3D Experience
   Three.js Scene & Interactions
   ======================================== */

(function () {
    'use strict';

    // === Globals ===
    let scene, camera, renderer;
    let particles, heroMesh, floatingShapes = [];
    let mouseX = 0, mouseY = 0;
    let scrollY = 0, targetScrollY = 0;
    let clock;
    const PARTICLE_COUNT = 2500;

    // === Init ===
    function init() {
        clock = new THREE.Clock();

        // Scene
        scene = new THREE.Scene();
        scene.fog = new THREE.FogExp2(0x050510, 0.035);

        // Camera
        camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
        camera.position.set(0, 0, 30);

        // Renderer
        const canvas = document.getElementById('three-canvas');
        renderer = new THREE.WebGLRenderer({
            canvas: canvas,
            antialias: true,
            alpha: true,
            powerPreference: 'high-performance'
        });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setClearColor(0x050510, 1);

        // Lighting
        createLights();

        // Objects
        createParticles();
        createHeroObject();
        createFloatingShapes();
        createCosmicRings();

        // Showcase mini-scenes
        createShowcaseScenes();

        // Event Listeners
        window.addEventListener('resize', onWindowResize);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('scroll', onScroll);
        setupNavigation();
        setupScrollReveal();
        setupContactForm();

        // Go!
        animate();
    }

    // === Lights ===
    function createLights() {
        const ambientLight = new THREE.AmbientLight(0x6c5ce7, 0.3);
        scene.add(ambientLight);

        const pointLight1 = new THREE.PointLight(0xa855f7, 2, 100);
        pointLight1.position.set(20, 20, 20);
        scene.add(pointLight1);

        const pointLight2 = new THREE.PointLight(0x06b6d4, 1.5, 80);
        pointLight2.position.set(-20, -10, 15);
        scene.add(pointLight2);

        const pointLight3 = new THREE.PointLight(0xec4899, 1, 60);
        pointLight3.position.set(0, -20, 10);
        scene.add(pointLight3);
    }

    // === Particle System ===
    function createParticles() {
        const geometry = new THREE.BufferGeometry();
        const positions = new Float32Array(PARTICLE_COUNT * 3);
        const colors = new Float32Array(PARTICLE_COUNT * 3);
        const sizes = new Float32Array(PARTICLE_COUNT);

        const colorPalette = [
            new THREE.Color(0x6c5ce7),
            new THREE.Color(0xa855f7),
            new THREE.Color(0x06b6d4),
            new THREE.Color(0xec4899),
            new THREE.Color(0xffffff)
        ];

        for (let i = 0; i < PARTICLE_COUNT; i++) {
            const i3 = i * 3;
            // Distribute in a large sphere
            const radius = 50 + Math.random() * 80;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);

            positions[i3] = radius * Math.sin(phi) * Math.cos(theta);
            positions[i3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
            positions[i3 + 2] = radius * Math.cos(phi) - 40;

            const color = colorPalette[Math.floor(Math.random() * colorPalette.length)];
            colors[i3] = color.r;
            colors[i3 + 1] = color.g;
            colors[i3 + 2] = color.b;

            sizes[i] = Math.random() * 2 + 0.5;
        }

        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

        const material = new THREE.PointsMaterial({
            size: 0.15,
            vertexColors: true,
            transparent: true,
            opacity: 0.8,
            blending: THREE.AdditiveBlending,
            sizeAttenuation: true,
            depthWrite: false
        });

        particles = new THREE.Points(geometry, material);
        scene.add(particles);
    }

    // === Hero Object — Torus Knot ===
    function createHeroObject() {
        const group = new THREE.Group();

        // Outer wireframe torus knot
        const geometry1 = new THREE.TorusKnotGeometry(5, 1.5, 128, 32, 2, 3);
        const material1 = new THREE.MeshPhongMaterial({
            color: 0x6c5ce7,
            wireframe: true,
            transparent: true,
            opacity: 0.4,
            emissive: 0x6c5ce7,
            emissiveIntensity: 0.15
        });
        const mesh1 = new THREE.Mesh(geometry1, material1);
        group.add(mesh1);

        // Inner solid torus knot (smaller)
        const geometry2 = new THREE.TorusKnotGeometry(4.8, 1.3, 128, 32, 2, 3);
        const material2 = new THREE.MeshPhongMaterial({
            color: 0xa855f7,
            transparent: true,
            opacity: 0.15,
            emissive: 0xa855f7,
            emissiveIntensity: 0.3,
            shininess: 100
        });
        const mesh2 = new THREE.Mesh(geometry2, material2);
        group.add(mesh2);

        // Glow sphere in the center
        const glowGeom = new THREE.SphereGeometry(2, 32, 32);
        const glowMat = new THREE.MeshBasicMaterial({
            color: 0x6c5ce7,
            transparent: true,
            opacity: 0.05
        });
        const glowMesh = new THREE.Mesh(glowGeom, glowMat);
        group.add(glowMesh);

        group.position.set(0, 2, 20);
        scene.add(group);
        heroMesh = group;
    }

    // === Floating Shapes ===
    function createFloatingShapes() {
        const geometries = [
            new THREE.IcosahedronGeometry(1.2, 0),
            new THREE.OctahedronGeometry(1, 0),
            new THREE.TetrahedronGeometry(1, 0),
            new THREE.DodecahedronGeometry(0.9, 0),
            new THREE.BoxGeometry(1.2, 1.2, 1.2),
            new THREE.IcosahedronGeometry(0.8, 1),
            new THREE.OctahedronGeometry(1.3, 0),
            new THREE.TorusGeometry(0.8, 0.3, 8, 16),
        ];

        const colors = [0x6c5ce7, 0xa855f7, 0x06b6d4, 0xec4899, 0x8b5cf6, 0x14b8a6, 0xf43f5e, 0x3b82f6];

        for (let i = 0; i < 20; i++) {
            const geom = geometries[i % geometries.length];
            const mat = new THREE.MeshPhongMaterial({
                color: colors[i % colors.length],
                wireframe: Math.random() > 0.5,
                transparent: true,
                opacity: Math.random() * 0.4 + 0.2,
                emissive: colors[i % colors.length],
                emissiveIntensity: 0.1,
                shininess: 80
            });
            const mesh = new THREE.Mesh(geom, mat);

            // Spread across a large volume
            const angle = (i / 20) * Math.PI * 2;
            const radius = 15 + Math.random() * 30;
            mesh.position.set(
                Math.cos(angle) * radius + (Math.random() - 0.5) * 10,
                (Math.random() - 0.5) * 40,
                Math.sin(angle) * radius - 20 + (Math.random() - 0.5) * 20
            );

            mesh.rotation.set(
                Math.random() * Math.PI,
                Math.random() * Math.PI,
                Math.random() * Math.PI
            );

            mesh.userData = {
                orbitRadius: radius,
                orbitAngle: angle,
                rotationSpeed: (Math.random() - 0.5) * 0.02,
                floatSpeed: Math.random() * 0.5 + 0.3,
                floatAmplitude: Math.random() * 2 + 0.5,
                baseY: mesh.position.y
            };

            scene.add(mesh);
            floatingShapes.push(mesh);
        }
    }

    // === Cosmic Rings ===
    function createCosmicRings() {
        for (let i = 0; i < 3; i++) {
            const geometry = new THREE.TorusGeometry(12 + i * 5, 0.05, 16, 100);
            const material = new THREE.MeshBasicMaterial({
                color: [0x6c5ce7, 0xa855f7, 0x06b6d4][i],
                transparent: true,
                opacity: 0.15,
                blending: THREE.AdditiveBlending
            });
            const ring = new THREE.Mesh(geometry, material);
            ring.position.set(0, -30 - i * 15, -20);
            ring.rotation.x = Math.PI * 0.4 + i * 0.1;
            ring.rotation.z = i * 0.3;
            ring.userData = { rotSpeed: 0.001 + i * 0.0005 };
            scene.add(ring);
            floatingShapes.push(ring);
        }
    }

    // === Showcase Mini Scenes ===
    function createShowcaseScenes() {
        // Add small particle clusters visible at different scroll depths
        for (let s = 0; s < 4; s++) {
            const geometry = new THREE.BufferGeometry();
            const count = 200;
            const positions = new Float32Array(count * 3);

            for (let i = 0; i < count; i++) {
                const i3 = i * 3;
                const r = 5 + Math.random() * 3;
                const theta = Math.random() * Math.PI * 2;
                const phi = Math.acos(2 * Math.random() - 1);
                positions[i3] = r * Math.sin(phi) * Math.cos(theta) + (s - 1.5) * 15;
                positions[i3 + 1] = r * Math.sin(phi) * Math.sin(theta) - 60 - s * 25;
                positions[i3 + 2] = r * Math.cos(phi) - 10;
            }

            geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

            const colors = [0x6c5ce7, 0xa855f7, 0x06b6d4, 0xec4899];
            const material = new THREE.PointsMaterial({
                size: 0.1,
                color: colors[s],
                transparent: true,
                opacity: 0.6,
                blending: THREE.AdditiveBlending,
                depthWrite: false
            });

            const cluster = new THREE.Points(geometry, material);
            cluster.userData = { rotSpeed: (Math.random() - 0.5) * 0.005 };
            scene.add(cluster);
            floatingShapes.push(cluster);
        }
    }

    // === Event Handlers ===
    function onWindowResize() {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight);
    }

    function onMouseMove(event) {
        mouseX = (event.clientX / window.innerWidth) * 2 - 1;
        mouseY = -(event.clientY / window.innerHeight) * 2 + 1;
    }

    function onScroll() {
        targetScrollY = window.scrollY;
        updateNavbar();
        updateScrollProgress();
        updateActiveNavLink();
    }

    // === Navigation ===
    function setupNavigation() {
        const toggle = document.getElementById('menu-toggle');
        const mobile = document.getElementById('mobile-menu');

        if (toggle && mobile) {
            toggle.addEventListener('click', function () {
                toggle.classList.toggle('active');
                mobile.classList.toggle('open');
            });

            mobile.querySelectorAll('.mobile-link').forEach(function (link) {
                link.addEventListener('click', function () {
                    toggle.classList.remove('active');
                    mobile.classList.remove('open');
                });
            });
        }
    }

    function updateNavbar() {
        var navbar = document.getElementById('navbar');
        if (navbar) {
            if (window.scrollY > 50) {
                navbar.classList.add('scrolled');
            } else {
                navbar.classList.remove('scrolled');
            }
        }
    }

    function updateScrollProgress() {
        var bar = document.getElementById('scroll-progress');
        if (bar) {
            var scrollTop = window.scrollY;
            var docHeight = document.documentElement.scrollHeight - window.innerHeight;
            var progress = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
            bar.style.width = progress + '%';
        }
    }

    function updateActiveNavLink() {
        var sections = document.querySelectorAll('.section');
        var links = document.querySelectorAll('.nav-link');
        var scrollPos = window.scrollY + window.innerHeight / 3;

        sections.forEach(function (section) {
            if (scrollPos >= section.offsetTop && scrollPos < section.offsetTop + section.offsetHeight) {
                var id = section.getAttribute('id');
                links.forEach(function (link) {
                    link.classList.remove('active');
                    if (link.getAttribute('href') === '#' + id) {
                        link.classList.add('active');
                    }
                });
            }
        });
    }

    // === Scroll Reveal ===
    function setupScrollReveal() {
        var cards = document.querySelectorAll('.reveal-card');

        function checkReveal() {
            cards.forEach(function (card) {
                var rect = card.getBoundingClientRect();
                var delay = parseInt(card.getAttribute('data-delay') || '0') * 150;
                if (rect.top < window.innerHeight * 0.85) {
                    setTimeout(function () {
                        card.classList.add('visible');
                    }, delay);
                }
            });
        }

        window.addEventListener('scroll', checkReveal);
        checkReveal();
    }

    // === Contact Form ===
    function setupContactForm() {
        var form = document.getElementById('contact-form');
        if (form) {
            form.addEventListener('submit', function (e) {
                e.preventDefault();
                var btn = form.querySelector('button[type="submit"]');
                var originalText = btn.innerHTML;
                btn.innerHTML = '<span>✓ Message Sent!</span>';
                btn.style.background = 'linear-gradient(135deg, #14b8a6, #06b6d4)';
                setTimeout(function () {
                    btn.innerHTML = originalText;
                    btn.style.background = '';
                    form.reset();
                }, 3000);
            });
        }
    }

    // === Animation Loop ===
    function animate() {
        requestAnimationFrame(animate);

        var time = clock.getElapsedTime();
        var delta = clock.getDelta();

        // Smooth scroll interpolation
        scrollY += (targetScrollY - scrollY) * 0.08;
        var scrollFraction = scrollY / (document.documentElement.scrollHeight - window.innerHeight || 1);

        // --- Camera Motion ---
        // Move camera through the scene based on scroll
        camera.position.y = 2 - scrollFraction * 120;
        camera.position.z = 30 - scrollFraction * 15;
        camera.position.x = Math.sin(scrollFraction * Math.PI * 2) * 3;

        // Mouse parallax on camera
        camera.rotation.y = mouseX * 0.05;
        camera.rotation.x = mouseY * 0.03;

        // --- Particles ---
        if (particles) {
            particles.rotation.y += 0.0003;
            particles.rotation.x += 0.0001;

            // Subtle wave on particle positions
            var positions = particles.geometry.attributes.position.array;
            for (var i = 0; i < PARTICLE_COUNT; i++) {
                var i3 = i * 3;
                positions[i3 + 1] += Math.sin(time * 0.3 + i * 0.01) * 0.002;
            }
            particles.geometry.attributes.position.needsUpdate = true;
        }

        // --- Hero Mesh ---
        if (heroMesh) {
            heroMesh.rotation.x = time * 0.15 + mouseY * 0.3;
            heroMesh.rotation.y = time * 0.2 + mouseX * 0.3;
            heroMesh.rotation.z = time * 0.05;

            // Breathe animation
            var breathe = 1 + Math.sin(time * 0.8) * 0.05;
            heroMesh.scale.set(breathe, breathe, breathe);

            // Follow mouse slightly
            heroMesh.position.x = mouseX * 2;
            heroMesh.position.y = 2 + mouseY * 1.5;

            // Fade out hero as we scroll
            var heroOpacity = Math.max(0, 1 - scrollFraction * 4);
            heroMesh.children.forEach(function (child) {
                if (child.material) {
                    child.material.opacity = child.material.userData
                        ? child.material.userData.baseOpacity * heroOpacity
                        : heroOpacity * 0.4;
                }
            });
        }

        // --- Floating Shapes ---
        floatingShapes.forEach(function (shape, index) {
            var ud = shape.userData;

            if (ud.rotationSpeed !== undefined) {
                shape.rotation.x += ud.rotationSpeed;
                shape.rotation.y += ud.rotationSpeed * 0.7;
                shape.rotation.z += ud.rotationSpeed * 0.3;
            }

            if (ud.floatSpeed !== undefined) {
                shape.position.y = ud.baseY + Math.sin(time * ud.floatSpeed + index) * ud.floatAmplitude;
            }

            if (ud.rotSpeed !== undefined) {
                shape.rotation.y += ud.rotSpeed;
                shape.rotation.z += ud.rotSpeed * 0.5;
            }

            // Mouse interaction for nearby objects
            if (shape.position.distanceTo(camera.position) < 50) {
                shape.position.x += mouseX * 0.01;
                shape.position.y += mouseY * 0.01;
            }
        });

        // Render
        renderer.render(scene, camera);
    }

    // === Start ===
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
