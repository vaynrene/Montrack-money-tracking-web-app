function initializeParticles() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        return;
    }

    const canvas = document.createElement('canvas');
    canvas.id = 'particle-canvas';
    document.body.insertBefore(canvas, document.body.firstChild);

    const ctx = canvas.getContext('2d');
    let particles = [];
    let mouseX = 0;
    let mouseY = 0;


    const isLoginPage = window.location.pathname.includes('login.php');
    const maxParticles = isLoginPage ? 150 : 30;


    function resizeCanvas() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    resizeCanvas();


    let resizeTimeout;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(resizeCanvas, 150);
    });


    function getThemeColors() {
        const theme = document.documentElement.getAttribute('data-theme') || 'dark';
        if (theme === 'light') {
            return {
                dust: ['#b8860b', '#333', '#666'],
                money: ['#333', '#666', '#b8860b'],
                background: 'rgba(0, 0, 0, 0.4)'
            };
        } else {
            return {
                dust: ['gold', '#ffd700', '#fff'],
                money: ['gold', '#ffd700', '#fff'],
                background: 'rgba(0, 0, 0, 0.4)'
            };
        }
    }


    class Particle {
        constructor(x, y, type) {
            this.x = x;
            this.y = y;
            this.type = type;
            this.life = 1;
            this.decay = type === 'burst' ? 0.02 : (type === 'spark' ? 0.03 : 0.001);
            
            if (type === 'dust') {
                this.size = Math.random() * 2 + 1;
                this.speedY = Math.random() * 0.5 + 0.2;
                this.speedX = Math.random() * 0.4 - 0.2;
                this.oscillation = Math.random() * 0.02;
                this.angle = Math.random() * Math.PI * 2;
                this.color = getThemeColors().dust[Math.floor(Math.random() * getThemeColors().dust.length)];
                this.opacity = isLoginPage ? Math.random() * 0.3 + 0.3 : Math.random() * 0.15 + 0.1;
            } else if (type === 'money') {
                this.size = Math.random() * 15 + 12;
                this.speedY = Math.random() * 0.3 + 0.1;
                this.speedX = Math.random() * 0.6 - 0.3;
                this.rotation = 0;
                this.rotationSpeed = Math.random() * 0.02 - 0.01;
                this.symbols = ['₱', '$', '€', '£', '¥'];
                this.symbol = this.symbols[Math.floor(Math.random() * this.symbols.length)];
                this.color = getThemeColors().money[Math.floor(Math.random() * getThemeColors().money.length)];
                this.opacity = Math.random() * 0.3 + 0.4;
            } else if (type === 'spark') {
                this.size = Math.random() * 3 + 1;
                this.speedX = (Math.random() - 0.5) * 2;
                this.speedY = (Math.random() - 0.5) * 2;
                this.color = getThemeColors().dust[Math.floor(Math.random() * getThemeColors().dust.length)];
                this.opacity = 0.8;
            } else if (type === 'burst') {
                this.size = Math.random() * 4 + 2;
                const angle = Math.random() * Math.PI * 2;
                const speed = Math.random() * 4 + 2;
                this.speedX = Math.cos(angle) * speed;
                this.speedY = Math.sin(angle) * speed;
                this.gravity = 0.1;
                this.color = getThemeColors().dust[Math.floor(Math.random() * getThemeColors().dust.length)];
                this.opacity = 1;
            }
        }

        update() {
            if (this.type === 'dust') {
                this.y -= this.speedY;
                this.angle += this.oscillation;
                this.x += Math.sin(this.angle) * 0.5 + this.speedX;
                this.life -= this.decay;
            } else if (this.type === 'money') {
                this.y -= this.speedY;
                this.x += this.speedX;
                this.rotation += this.rotationSpeed;
                if (this.y < -50) this.y = canvas.height + 50;
                if (this.x < -50) this.x = canvas.width + 50;
                if (this.x > canvas.width + 50) this.x = -50;
            } else if (this.type === 'spark') {
                this.x += this.speedX;
                this.y += this.speedY;
                this.life -= this.decay;
            } else if (this.type === 'burst') {
                this.x += this.speedX;
                this.y += this.speedY;
                this.speedY += this.gravity;
                this.life -= this.decay;
            }
        }

        draw() {
            ctx.save();
            ctx.globalAlpha = this.opacity * this.life;

            if (this.type === 'dust' || this.type === 'spark' || this.type === 'burst') {
                ctx.fillStyle = this.color;
                ctx.beginPath();
                ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
                ctx.fill();
            } else if (this.type === 'money') {
                ctx.fillStyle = this.color;
                ctx.translate(this.x, this.y);
                ctx.rotate(this.rotation);
                ctx.font = `${this.size}px Inter, sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(this.symbol, 0, 0);
            }

            ctx.restore();
        }

        isDead() {
            return this.life <= 0 || this.opacity <= 0;
        }
    }


    function initAmbientParticles() {
        const dustCount = isLoginPage ? 40 : 15;
        
        for (let i = 0; i < dustCount; i++) {
            particles.push(new Particle(
                Math.random() * canvas.width,
                Math.random() * canvas.height,
                'dust'
            ));
        }

        if (isLoginPage) {
            for (let i = 0; i < 8; i++) {
                particles.push(new Particle(
                    Math.random() * canvas.width,
                    Math.random() * canvas.height,
                    'money'
                ));
            }
        }
    }


    if (isLoginPage) {
        document.addEventListener('mousemove', (e) => {
            mouseX = e.clientX;
            mouseY = e.clientY;

            if (particles.length < maxParticles && Math.random() > 0.7) {
                particles.push(new Particle(mouseX, mouseY, 'spark'));
            }
        });


        document.addEventListener('click', (e) => {
            for (let i = 0; i < 12; i++) {
                particles.push(new Particle(e.clientX, e.clientY, 'burst'));
            }
        });
    }


    let lastTime = 0;
    function animate(currentTime) {
        const deltaTime = currentTime - lastTime;
        lastTime = currentTime;


        ctx.clearRect(0, 0, canvas.width, canvas.height);


        for (let i = particles.length - 1; i >= 0; i--) {
            particles[i].update();
            particles[i].draw();

            if (particles[i].isDead()) {
                particles.splice(i, 1);
            }
        }


        const targetDust = isLoginPage ? 40 : 15;
        const dustParticles = particles.filter(p => p.type === 'dust').length;
        
        if (dustParticles < targetDust && particles.length < maxParticles) {
            particles.push(new Particle(
                Math.random() * canvas.width,
                canvas.height + 20,
                'dust'
            ));
        }

        requestAnimationFrame(animate);
    }


    initAmbientParticles();
    requestAnimationFrame(animate);
}


if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initializeParticles);
} else {
    initializeParticles();
}
