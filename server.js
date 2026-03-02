const express = require('express');
const cors = require('cors');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
const port = 8080;

app.use(cors());
app.use(express.json());

// 1. SQLite 데이터베이스 연결 (절대 경로 사용)
const dbPath = path.resolve(__dirname, 'database_v6.sqlite');
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('❌ 데이터베이스 연결 실패:', err.message);
    } else {
        console.log(`✅ SQLite 데이터베이스(${dbPath})에 연결되었습니다.`);
        initializeDatabase();
    }
});

// 2. 초기 테이블 생성 및 가짜 데이터 밀어넣기 함수
function initializeDatabase() {
    db.serialize(() => {
        // SD(판매/재고) 부문 테이블 생성
        db.run(`CREATE TABLE IF NOT EXISTS inventory (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            company TEXT,
            unit TEXT,
            item TEXT,
            code TEXT,
            baseCost INTEGER,
            endCost INTEGER,
            baseLogis INTEGER,
            endLogis INTEGER,
            transit INTEGER,
            diff INTEGER
        )`);

        // 처음 실행 시에만 데이터 10건(샘플용) 밀어넣기
        db.get("SELECT COUNT(*) as count FROM inventory", (err, row) => {
            if (row && row.count === 0) {
                console.log("초기 재고 데이터를 생성합니다...");
                const stmt = db.prepare(`INSERT INTO inventory (company, unit, item, code, baseCost, endCost, baseLogis, endLogis, transit, diff) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
                for (let i = 0; i < 15; i++) {
                    stmt.run(
                        '00010 (주)창성',
                        i % 2 === 0 ? '101 중앙연구소' : '111 분말_INC',
                        i % 3 === 0 ? '소계' : '합계',
                        `5700${i.toString().padStart(2, '0')}`,
                        Math.floor(Math.random() * 10000000),
                        Math.floor(Math.random() * 10000000),
                        Math.floor(Math.random() * 10000000),
                        Math.floor(Math.random() * 10000000),
                        Math.floor(Math.random() * 50000),
                        0
                    );
                }
                stmt.finalize();
            }
        });

        // MF(생산) 부문 테이블 생성
        db.run(`CREATE TABLE IF NOT EXISTS production (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            line TEXT,
            product TEXT,
            planQty INTEGER,
            actQty INTEGER,
            status TEXT
        )`);

        db.get("SELECT COUNT(*) as count FROM production", (err, row) => {
            if (row && row.count === 0) {
                console.log("초기 생산 데이터를 생성합니다...");
                const stmt = db.prepare(`INSERT INTO production (line, product, planQty, actQty, status) VALUES (?, ?, ?, ?, ?)`);
                for (let i = 0; i < 15; i++) {
                    stmt.run(
                        i % 2 === 0 ? '제 1공장 A라인' : '제 2공장 B라인',
                        i % 3 === 0 ? '특수합금(MF-A)' : '일반합금(MF-B)',
                        Math.floor(Math.random() * 500) + 100,
                        Math.floor(Math.random() * 500) + 50,
                        i % 5 === 0 ? '불량발생' : '정상'
                    );
                }
                stmt.finalize();
            }
        });
        // 기존 테이블들...

        // 1. roles 테이블 (권한 그룹)
        db.run(`CREATE TABLE IF NOT EXISTS roles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            role_name TEXT UNIQUE,
            description TEXT
        )`);

        db.get("SELECT COUNT(*) as count FROM roles", (err, row) => {
            if (row && row.count === 0) {
                console.log("초기 Role 데이터를 생성합니다...");
                const stmt = db.prepare(`INSERT INTO roles (role_name, description) VALUES (?, ?)`);
                stmt.run('ADMIN', '전체 시스템 관리자');
                stmt.run('USER', '일반 사용자');
                stmt.finalize();
            }
        });

        // 2. users 테이블 (사용자 정보 - role_id 컬럼 제거)
        // (SQLite는 컬럼 삭제가 복잡하므로, 조회 시 무시하도록 로직 설계)
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE,
            password TEXT,
            name TEXT,
            department TEXT,
            is_active BOOLEAN DEFAULT 1
        )`);

        db.get("SELECT COUNT(*) as count FROM users", (err, row) => {
            if (row && row.count === 0) {
                console.log("초기 관리자 및 테스트 사용자 데이터를 생성합니다...");
                // 초기 유저 (role_id 컬럼 제외)
                const stmt = db.prepare(`INSERT INTO users (username, password, name, department) VALUES (?, ?, ?, ?)`);
                stmt.run('admin', '1234', '시스템 관리자', '전산실');
                stmt.run('user1', '1234', '홍길동', '영업부');
                stmt.run('user2', '1234', '김철수', '생산부');
                stmt.finalize();
            }
        });

        // 2-5. user_roles 브릿지 테이블 (N:M 다대다 연결)
        db.run(`CREATE TABLE IF NOT EXISTS user_roles (
            user_id INTEGER,
            role_id INTEGER,
            PRIMARY KEY (user_id, role_id),
            FOREIGN KEY(user_id) REFERENCES users(id),
            FOREIGN KEY(role_id) REFERENCES roles(id)
        )`);

        db.get("SELECT COUNT(*) as count FROM user_roles", (err, row) => {
            if (row && row.count === 0) {
                console.log("초기 사용자-Role 매핑 데이터를 생성합니다...");
                const stmt = db.prepare(`INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)`);
                // admin (ID 1) 에게 ADMIN(1) 및 USER(2) 역할 동시 부여
                stmt.run(1, 1);
                stmt.run(1, 2);
                // user1 (ID 2), user2 (ID 3) 에게 USER(2) 역할 부여
                stmt.run(2, 2);
                stmt.run(3, 2);
                stmt.finalize();
            }
        });

        // 3. role_menus 테이블 (권한별 메뉴 접근 관리)
        db.run(`CREATE TABLE IF NOT EXISTS role_menus (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            role_id INTEGER,
            menu_id TEXT,
            FOREIGN KEY(role_id) REFERENCES roles(id)
        )`);

        // Admin 권한에 기본 메뉴 할당 (테스트용)
        db.get("SELECT COUNT(*) as count FROM role_menus", (err, row) => {
            if (row && row.count === 0) {
                console.log("초기 권한-메뉴 매핑 데이터를 생성합니다...");
                const stmt = db.prepare(`INSERT INTO role_menus (role_id, menu_id) VALUES (?, ?)`);
                // admin에게 커스텀 대시보드와 사용자/권한 관리 메뉴 할당
                stmt.run(1, 'menu_custom_dashboard');
                stmt.run(1, 'menu_admin_users');
                stmt.run(1, 'menu_admin_roles');
                stmt.finalize();
            }
        });

        // 4. programs 테이블 (프로그램 및 소스코드 맵핑)
        db.run(`CREATE TABLE IF NOT EXISTS programs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            program_id TEXT UNIQUE,
            program_name TEXT,
            source_path TEXT,
            description TEXT,
            is_active INTEGER DEFAULT 1,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        // 4-5. role_menu_config 테이블 (Role별 메뉴 트리 구조 및 다국어 이름 관리)
        db.run(`CREATE TABLE IF NOT EXISTS role_menu_config (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            role_id INTEGER,
            parent_id INTEGER,
            type TEXT, -- 'FOLDER', 'PROGRAM', 'SEPARATOR'
            menu_id TEXT, -- programs.program_id (FOLDER나 SEPARATOR는 null)
            menu_type TEXT DEFAULT 'STANDARD', -- 'STANDARD', 'CUSTOM'
            title_ko TEXT,
            title_en TEXT,
            title_zh TEXT,
            sequence INTEGER,
            FOREIGN KEY(role_id) REFERENCES roles(id)
        )`);

        db.get("SELECT COUNT(*) as count FROM programs", (err, row) => {
            if (row && row.count === 0) {
                console.log("초기 프로그램 데이터를 생성합니다...");
                const stmt = db.prepare(`INSERT INTO programs (program_id, program_name, source_path, description) VALUES (?, ?, ?, ?)`);
                stmt.run('menu_sd', '판매/재고 현황', '/pages/Sales/SDPage.jsx', '실시간 재고 및 판매 데이터를 조회하는 화면');
                stmt.run('menu_mf_1', '생산 실적 현황', '/pages/Production/MFPage.jsx', '생산 라인별 실적 및 가동률 대시보드');
                stmt.run('menu_admin_users', '사용자 마스터', '/pages/Admin/UserManagement.jsx', '시스템 사용자 계정 및 권한 부여 관리');
                stmt.run('menu_admin_roles', '역할 마스터', '/pages/Admin/RoleManagement.jsx', '시스템 역할 및 권한 매핑 관리');
                stmt.run('menu_admin_programs', '프로그램 마스터', '/pages/Admin/ProgramManagement.jsx', '메뉴와 소스 연동을 정의하는 프로그램 관리');
                stmt.run('menu_bom', 'BOM 마스터', '/pages/admin/BOMManagement.jsx', '자재 소요량(BOM) 관리 및 조회');
                stmt.run('menu_routing', '라우팅 마스터', '/pages/admin/RoutingManagement.jsx', '공정 경로(Routing) 관리 및 조회');
                stmt.run('menu_admin_role_menus', '메뉴 에디터', '/pages/admin/RoleMenuEditor.jsx', '역할별 사이드바 메뉴 트리 구성 및 시뮬레이션');
                stmt.finalize();
            }
        });

        // 초기 Role Menu Config (ADMIN 전용 샘플 구성)
        db.get("SELECT COUNT(*) as count FROM role_menu_config", (err, row) => {
            if (row && row.count === 0) {
                console.log("초기 Role 메뉴 구성 데이터를 생성합니다...");

                // 1. ADMIN (role_id: 1) 전용 구성
                const ins = `INSERT INTO role_menu_config (role_id, parent_id, type, menu_id, menu_type, title_ko, title_en, title_zh, sequence) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`;

                // 루트: ERP 시스템
                db.run(ins, [1, null, 'FOLDER', null, 'STANDARD', 'G-ERP 시스템', 'G-ERP System', 'G-ERP 系统', 1], function () {
                    const gErpId = this.lastID;

                    // 대시보드
                    db.run(ins, [1, gErpId, 'PROGRAM', 'menu_custom_dashboard', 'CUSTOM', '경영진 대시보드', 'Exec Dashboard', '决策仪表板', 0]);

                    // 폴더: 시스템 관리
                    db.run(ins, [1, gErpId, 'FOLDER', null, 'STANDARD', '시스템 제어판', 'System Admin', '系统管理', 10], function () {
                        const adminFolderId = this.lastID;
                        const s = db.prepare(ins);
                        s.run(1, adminFolderId, 'PROGRAM', 'menu_admin_users', 'CUSTOM', '사용자 마스터', 'User Master', '用户管理', 1);
                        s.run(1, adminFolderId, 'PROGRAM', 'menu_admin_roles', 'CUSTOM', '역할 마스터', 'Role Master', '角色与权限', 2);
                        s.run(1, adminFolderId, 'PROGRAM', 'menu_admin_programs', 'CUSTOM', '프로그램 마스터', 'Program Master', '程序主档', 3);
                        s.run(1, adminFolderId, 'PROGRAM', 'menu_admin_role_menus', 'CUSTOM', '메뉴 에디터', 'Menu Editor', '菜单编辑器', 4);
                        s.finalize();
                    });

                    // 폴더: 생산 관리
                    db.run(ins, [1, gErpId, 'FOLDER', null, 'STANDARD', '생산부문 (MF)', 'Production', '生产部门', 20], function () {
                        const proFolderId = this.lastID;
                        const s = db.prepare(ins);
                        s.run(1, proFolderId, 'PROGRAM', 'menu_mf_1', 'STANDARD', '생산 실적 현황', 'Production Status', '生产进度', 1);
                        s.run(1, proFolderId, 'PROGRAM', 'menu_bom', 'CUSTOM', 'BOM 상세 관리', 'BOM Management', 'BOM 管理', 2);
                        s.run(1, proFolderId, 'PROGRAM', 'menu_routing', 'CUSTOM', '라우팅 정보', 'Routing Info', '工艺路线', 3);
                        s.finalize();
                    });

                    // 기타 폴더들 (구조 재현)
                    db.run(ins, [1, gErpId, 'FOLDER', null, 'STANDARD', '판매부문 (SD)', 'Sales & Distribution', '销售与分销', 30], function () {
                        db.run(ins, [1, this.lastID, 'PROGRAM', 'menu_sd', 'STANDARD', '판매/재고 현황', 'Sales Status', '销售状态', 1]);
                    });

                    db.run(ins, [1, gErpId, 'SEPARATOR', null, 'STANDARD', '----', '----', '----', 25]);
                });
            }
        });

        // 5. BOM 테이블
        db.run(`CREATE TABLE IF NOT EXISTS bom (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            parent_item TEXT,
            child_item TEXT,
            qty REAL,
            unit TEXT,
            process_seq INTEGER,
            description TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        db.get("SELECT COUNT(*) as count FROM bom", (err, row) => {
            if (row && row.count === 0) {
                console.log("초기 BOM 데이터를 생성합니다 (100건)...");
                const stmt = db.prepare(`INSERT INTO bom (parent_item, child_item, qty, unit, process_seq, description) VALUES (?, ?, ?, ?, ?, ?)`);
                for (let i = 1; i <= 100; i++) {
                    const parentId = Math.floor((i - 1) / 5) + 1;
                    stmt.run(
                        `P-ITEM-${parentId.toString().padStart(3, '0')}`,
                        `C-PART-${i.toString().padStart(3, '0')}`,
                        (Math.random() * 10).toFixed(2),
                        'EA',
                        (i % 5) + 1,
                        `BOM Component for Parent Item ${parentId}`
                    );
                }
                stmt.finalize();
            }
        });

        // 6. Routing 테이블
        db.run(`CREATE TABLE IF NOT EXISTS routing (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_code TEXT,
            op_seq INTEGER,
            work_center TEXT,
            work_center_name TEXT,
            setup_time INTEGER,
            run_time INTEGER,
            machine_code TEXT,
            description TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )`);

        db.get("SELECT COUNT(*) as count FROM routing", (err, row) => {
            if (row && row.count === 0) {
                console.log("초기 Routing 데이터를 생성합니다 (100건)...");
                const stmt = db.prepare(`INSERT INTO routing (item_code, op_seq, work_center, work_center_name, setup_time, run_time, machine_code, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
                const centers = ['WC-100', 'WC-200', 'WC-300', 'WC-400'];
                const centerNames = ['절단공정', '가공공정', '조립공정', '포장공정'];
                for (let i = 1; i <= 100; i++) {
                    const cIdx = i % 4;
                    stmt.run(
                        `P-ITEM-${Math.ceil(i / 4).toString().padStart(3, '0')}`,
                        (i % 4 + 1) * 10,
                        centers[cIdx],
                        centerNames[cIdx],
                        Math.floor(Math.random() * 60),
                        Math.floor(Math.random() * 120),
                        `MC-${Math.floor(Math.random() * 10) + 1}`,
                        `Routing operation for sequence ${(i % 4 + 1) * 10}`
                    );
                }
                stmt.finalize();
            }
        });

    });
}

// ==================================
// API 라우트 정의 (React 프론트엔드와 통신할 주소들)
// ==================================

// SD (재고) 데이터 긁어오기 API
app.post('/api/data/mock_sd', (req, res) => {
    // req.body 에는 프론트에서 보낸 검색 필터값(날짜 등)이 들어있습니다.
    console.log('[재고부문] 검색 요청 파라미터:', req.body);

    // DB에서 목록 꺼내서 프론트로 전달
    db.all("SELECT * FROM inventory", [], (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        res.json(rows);
    });
});

// MF (생산) 데이터 긁어오기 API
app.post('/api/data/mock_mf', (req, res) => {
    console.log('[생산부문] 검색 요청 파라미터:', req.body);

    db.all("SELECT * FROM production", [], (err, rows) => {
        if (err) {
            res.status(500).json({ error: err.message });
            return;
        }
        res.json(rows);
    });
});

// ==================================
// 권한 및 사용자 관리 API
// ==================================

// 1. 로그인 인증 API
app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body;
    db.get(
        `SELECT id, username, name, department, is_active FROM users WHERE username = ? AND password = ?`,
        [username, password],
        (err, user) => {
            if (err) return res.status(500).json({ success: false, message: 'DB 에러' });
            if (!user) return res.status(401).json({ success: false, message: '아이디 또는 비밀번호가 잘못되었거나 비활성 계정입니다.' });

            if (user.is_active === 0) {
                return res.status(401).json({ success: false, message: '비활성화된 계정입니다.' });
            }

            // 권한 가져오기 (다대다)
            db.all(
                `SELECT r.id, r.role_name 
                 FROM user_roles ur 
                 JOIN roles r ON ur.role_id = r.id 
                 WHERE ur.user_id = ?`,
                [user.id],
                (err, roles) => {
                    if (err) return res.status(500).json({ success: false, message: '권한 조회 에러' });

                    user.role_ids = roles.map(r => r.id);
                    user.role_names = roles.map(r => r.role_name);

                    return res.json({
                        success: true,
                        message: '로그인 성공',
                        token: 'mock-jwt-token-123',
                        user: user
                    });
                }
            );
        }
    );
});

// 2. 관리자 - 전체 사용자 목록 조회 API (GROUP_CONCAT 활용)
app.get('/api/admin/users', (req, res) => {
    db.all(
        `SELECT 
            u.id, u.username, u.name, u.department, u.is_active,
            GROUP_CONCAT(r.id) as role_ids,
            GROUP_CONCAT(r.role_name) as role_names
         FROM users u 
         LEFT JOIN user_roles ur ON u.id = ur.user_id
         LEFT JOIN roles r ON ur.role_id = r.id
         GROUP BY u.id`,
        [],
        (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });

            // 프론트엔드 처리를 위해 문자열로 묶인 데이터('1,2')를 배열([1, 2])로 변환
            const formattedRows = rows.map(row => ({
                ...row,
                role_ids: row.role_ids ? row.role_ids.split(',').map(Number) : [],
                role_names: row.role_names ? row.role_names.split(',') : []
            }));

            res.json(formattedRows);
        }
    );
});

// 2-1. 관리자 - 신규 사용자 등록 API
app.post('/api/admin/users', (req, res) => {
    const { username, name, department, is_active } = req.body;
    const defaultPassword = '1234'; // 초기 비밀번호 통일

    // 필수 필드 체크
    if (!username || !name) {
        return res.status(400).json({ success: false, message: '아이디(사번)와 이름은 필수 항목입니다.' });
    }

    db.run(
        `INSERT INTO users (username, password, name, department, is_active) VALUES (?, ?, ?, ?, ?)`,
        [username, defaultPassword, name, department || '', is_active ? 1 : 0],
        function (err) {
            if (err) {
                // 제약 조건 위반 (ex: username 중복)
                return res.status(500).json({ success: false, message: '사용자 등록 실패 (아이디 중복 가능성)' });
            }
            res.json({ success: true, message: '신규 사용자가 성공적으로 등록되었습니다.', id: this.lastID });
        }
    );
});

// 3. 관리자 - 전체 역할(Role) 목록 조회 API
app.get('/api/admin/roles', (req, res) => {
    db.all("SELECT * FROM roles", [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// 4. 관리자 - 특정 사용자 권한(Roles) 복수 변경 API
app.put('/api/admin/users/:id/roles', (req, res) => {
    const userId = req.params.id;
    const { role_ids } = req.body; // 배열 형태로 받음 ex: [1, 2]

    if (!Array.isArray(role_ids)) {
        return res.status(400).json({ success: false, message: '올바른 Role 배열이 필요합니다.' });
    }

    // 트랜잭션 수동 처리 (테스트용이므로 단순 콜백 중첩 사용)
    db.serialize(() => {
        // 1. 기존 권한 모두 삭제
        db.run(`DELETE FROM user_roles WHERE user_id = ?`, [userId], (err) => {
            if (err) return res.status(500).json({ success: false, message: '기존 권한 삭제 실패' });

            // 2. 새로운 권한들 Insert
            if (role_ids.length > 0) {
                const placeholders = role_ids.map(() => '(?, ?)').join(',');
                const values = [];
                role_ids.forEach(rId => {
                    values.push(userId, rId);
                });

                db.run(`INSERT INTO user_roles (user_id, role_id) VALUES ${placeholders}`, values, function (err) {
                    if (err) {
                        console.error('권한 업데이트 쿼리 오류:', err);
                        return res.status(500).json({ success: false, message: '새 권한 부여 실패' });
                    }
                    res.json({ success: true, message: '권한이 성공적으로 변경되었습니다.' });
                });
            } else {
                // 권한을 모두 해제한 경우
                res.json({ success: true, message: '모든 권한이 해제되었습니다.' });
            }
        });
    });
});

// 5. 관리자 - 특정 사용자 비밀번호 초기화 ('1234') API
app.put('/api/admin/users/:id/reset-password', (req, res) => {
    const userId = req.params.id;
    const defaultPassword = '1234';

    db.run(`UPDATE users SET password = ? WHERE id = ?`, [defaultPassword, userId], function (err) {
        if (err) {
            console.error('비밀번호 초기화 에러:', err);
            return res.status(500).json({ success: false, message: '비밀번호 초기화 실패' });
        }
        res.json({ success: true, message: '비밀번호가 1234로 초기화되었습니다.' });
    });
});

// 5-1. 관리자 - 사용자 일괄 업데이트 (그리드 저장) API
app.put('/api/admin/users/batch', (req, res) => {
    const modifications = req.body;
    if (!Array.isArray(modifications) || modifications.length === 0) {
        return res.json({ success: true, message: '변경된 데이터가 없습니다.' });
    }

    db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        let errorOccurred = false;

        const stmt = db.prepare('UPDATE users SET name = ?, department = ?, is_active = ? WHERE id = ?');

        for (const user of modifications) {
            stmt.run([user.name, user.department, user.is_active ? 1 : 0, user.id], (err) => {
                if (err) errorOccurred = true;
            });
        }

        stmt.finalize();

        if (errorOccurred) {
            db.run('ROLLBACK');
            res.status(500).json({ success: false, message: '사용자 일괄 업데이트 중 오류가 발생했습니다.' });
        } else {
            db.run('COMMIT');
            res.json({ success: true, message: '사용자 정보가 성공적으로 저장되었습니다.' });
        }
    });
});

// 5-2. 관리자 - 역할 일괄 업데이트 (그리드 저장) API
app.put('/api/admin/roles/batch', (req, res) => {
    const modifications = req.body;
    if (!Array.isArray(modifications) || modifications.length === 0) {
        return res.json({ success: true, message: '변경된 데이터가 없습니다.' });
    }

    db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        let errorOccurred = false;

        const stmt = db.prepare('UPDATE roles SET role_name = ?, description = ? WHERE id = ?');

        for (const role of modifications) {
            stmt.run([role.role_name, role.description, role.id], (err) => {
                if (err) errorOccurred = true;
            });
        }

        stmt.finalize();

        if (errorOccurred) {
            db.run('ROLLBACK');
            res.status(500).json({ success: false, message: '역할 정보 일괄 업데이트 중 오류가 발생했습니다.' });
        } else {
            db.run('COMMIT');
            res.json({ success: true, message: '역할 정보가 성공적으로 저장되었습니다.' });
        }
    });
});

// 5-3. 관리자 - 프로그램 일괄 업데이트 (그리드 저장) API
app.put('/api/admin/programs/batch', (req, res) => {
    const modifications = req.body;
    if (!Array.isArray(modifications) || modifications.length === 0) {
        return res.json({ success: true, message: '변경된 데이터가 없습니다.' });
    }

    db.serialize(() => {
        db.run('BEGIN TRANSACTION');
        let errorOccurred = false;

        const stmt = db.prepare('UPDATE programs SET program_id = ?, program_name = ?, source_path = ?, description = ?, is_active = ? WHERE id = ?');

        for (const p of modifications) {
            stmt.run([p.program_id, p.program_name, p.source_path, p.description, p.is_active ? 1 : 0, p.id], (err) => {
                if (err) errorOccurred = true;
            });
        }

        stmt.finalize();

        if (errorOccurred) {
            db.run('ROLLBACK');
            res.status(500).json({ success: false, message: '프로그램 정보 일괄 업데이트 중 오류가 발생했습니다.' });
        } else {
            db.run('COMMIT');
            res.json({ success: true, message: '프로그램 정보가 성공적으로 저장되었습니다.' });
        }
    });
});

// 6. 사용자 - 본인 비밀번호 변경 API
app.put('/api/user/change-password', (req, res) => {
    // 실제 운영 환경에서는 JWT 토큰 등에서 userId를 추출해야 하지만,
    // 현재는 테스트용이므로 body에서 userId, oldPassword, newPassword를 받습니다.
    const { userId, oldPassword, newPassword } = req.body;

    if (!userId || !oldPassword || !newPassword) {
        return res.status(400).json({ success: false, message: '필수 파라미터가 누락되었습니다.' });
    }

    db.get(`SELECT password FROM users WHERE id = ?`, [userId], (err, user) => {
        if (err) return res.status(500).json({ success: false, message: 'DB 에러' });
        if (!user) return res.status(404).json({ success: false, message: '사용자를 찾을 수 없습니다.' });

        if (user.password !== oldPassword) {
            return res.status(401).json({ success: false, message: '현재 비밀번호가 일치하지 않습니다.' });
        }

        db.run(`UPDATE users SET password = ? WHERE id = ?`, [newPassword, userId], function (err) {
            if (err) return res.status(500).json({ success: false, message: '비밀번호 변경 실패' });
            res.json({ success: true, message: '비밀번호가 성공적으로 변경되었습니다.' });
        });
    });
});

// 7. 관리자 - 전체 프로그램(메뉴) 목록 조회 API
app.get('/api/admin/programs', (req, res) => {
    db.all("SELECT * FROM programs ORDER BY created_at DESC", [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// 9. 관리자 - 신규 프로그램 등록 API
app.post('/api/admin/programs', (req, res) => {
    const { program_id, program_name, source_path, description, is_active } = req.body;

    if (!program_id || !program_name || !source_path) {
        return res.status(400).json({ success: false, message: '프로그램ID, 프로그램명, 소스코드 경로는 필수입니다.' });
    }

    db.run(
        `INSERT INTO programs (program_id, program_name, source_path, description, is_active) VALUES (?, ?, ?, ?, ?)`,
        [program_id, program_name, source_path, description || '', is_active ? 1 : 0],
        function (err) {
            if (err) {
                return res.status(500).json({ success: false, message: '프로그램 등록 실패 (프로그램 ID 중복 가능성)' });
            }
            res.json({ success: true, message: '프로그램이 성공적으로 등록되었습니다.', id: this.lastID });
        }
    );
});

// 10. BOM 목록 조회
app.get('/api/admin/bom', (req, res) => {
    db.all("SELECT * FROM bom ORDER BY parent_item ASC, process_seq ASC", [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// 11. Routing 목록 조회
app.get('/api/admin/routing', (req, res) => {
    db.all("SELECT * FROM routing ORDER BY item_code ASC, op_seq ASC", [], (err, rows) => {
        if (err) return res.status(500).json({ error: err.message });
        res.json(rows);
    });
});

// 12. ROLE별 메뉴 구성 조회 (programs 테이블과 JOIN하여 menu_type 보장)
app.get('/api/admin/role-menu/:roleId', (req, res) => {
    const roleId = req.params.roleId;
    db.all(
        `SELECT r.*, 
            COALESCE(r.menu_type, 
                CASE WHEN p.source_path IS NOT NULL AND (
                    LOWER(p.source_path) LIKE '%/admin/%' OR 
                    LOWER(p.source_path) LIKE '%management%' OR
                    LOWER(p.source_path) LIKE '%dashboard%' OR
                    LOWER(p.source_path) LIKE '%editor%'
                ) THEN 'CUSTOM' 
                ELSE 'STANDARD' END
            ) as menu_type
        FROM role_menu_config r
        LEFT JOIN programs p ON r.menu_id = p.program_id
        WHERE r.role_id = ? 
        ORDER BY r.parent_id ASC, r.sequence ASC`,
        [roleId],
        (err, rows) => {
            if (err) return res.status(500).json({ error: err.message });
            res.json(rows);
        }
    );
});

// 12-1. 사용자별 전체 메뉴 조회 (모든 Role 합산 및 중복 제거)
app.get('/api/user/menus/:userId', (req, res) => {
    const userId = req.params.userId;
    console.log(`[메뉴 조회] UI 요청 - User ID: ${userId}`);

    // 1. 유저의 모든 Role ID 조회
    db.all(`SELECT role_id FROM user_roles WHERE user_id = ?`, [Number(userId)], (err, roles) => {
        if (err) return res.status(500).json({ error: '권한 조회 실패' });
        if (!roles || roles.length === 0) return res.json([]);

        const roleIds = roles.map(r => r.role_id);

        // 2. 해당 Role들의 모든 메뉴 구성 조회 (JOIN으로 menu_type 보정 포함)
        // [!] 주의: 여러 Role에 중복된 메뉴가 있을 수 있으므로 menu_id 기준으로 DISTINCT 처리하거나 로직 설계 필요
        // 여기선 단순 합산 후 프론트엔드에서 트리 구조 생성 시 중복 처리하도록 설계 (또는 DB에서 UNION)
        db.all(
            `SELECT DISTINCT r.id, r.role_id, r.parent_id, r.type, r.menu_id, r.title_ko, r.title_en, r.title_zh, r.sequence,
                COALESCE(r.menu_type, 
                    CASE WHEN p.source_path IS NOT NULL AND (
                        LOWER(p.source_path) LIKE '%/admin/%' OR 
                        LOWER(p.source_path) LIKE '%management%' OR
                        LOWER(p.source_path) LIKE '%dashboard%' OR
                        LOWER(p.source_path) LIKE '%editor%'
                    ) THEN 'CUSTOM' 
                    ELSE 'STANDARD' END
                ) as menu_type
            FROM role_menu_config r
            LEFT JOIN programs p ON r.menu_id = p.program_id
            WHERE r.role_id IN (${roleIds.join(',')})
            ORDER BY r.parent_id ASC, r.sequence ASC`,
            [],
            (err, rows) => {
                if (err) return res.status(500).json({ error: err.message });
                res.json(rows);
            }
        );
    });
});

// 13. ROLE별 메뉴 구성 일괄 저장 (Batch)
app.post('/api/admin/role-menu/:roleId/batch', (req, res) => {
    const roleId = req.params.roleId;
    const { config } = req.body; // config: [{ parent_id, type, menu_id, title_ko, title_en, title_zh, sequence }, ...]

    if (!Array.isArray(config)) {
        return res.status(400).json({ success: false, message: '올바른 구성 배열이 필요합니다.' });
    }

    console.log(`Saving Menu Batch for Role ${roleId}. Item Count: ${config.length}`);
    if (config.length > 0) console.log(`Example Item:`, JSON.stringify(config[0]));

    db.serialize(() => {
        db.run(`BEGIN TRANSACTION`);
        db.run(`DELETE FROM role_menu_config WHERE role_id = ?`, [roleId], function (err) {
            if (err) {
                db.run(`ROLLBACK`);
                return res.status(500).json({ success: false, message: '기존 구성 삭제 실패' });
            }

            let hasError = false;
            let insertCount = 0;
            const stmt = db.prepare(`INSERT INTO role_menu_config (id, role_id, parent_id, type, menu_id, menu_type, title_ko, title_en, title_zh, sequence) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

            config.forEach((item, idx) => {
                stmt.run(
                    item.id,
                    roleId,
                    item.parent_id === '__root__' ? null : (item.parent_id || null),
                    item.type,
                    item.menu_id,
                    item.menu_type || 'STANDARD',
                    item.title_ko,
                    item.title_en,
                    item.title_zh,
                    item.sequence || (idx + 1),
                    (err) => {
                        if (err) {
                            console.error(`Batch Insert Error for ID ${item.id}:`, err);
                            hasError = true;
                        } else {
                            insertCount++;
                        }
                    }
                );
            });

            stmt.finalize((err) => {
                if (err || hasError) {
                    db.run(`ROLLBACK`);
                    return res.status(500).json({ success: false, message: '서버 데이터베이스 오류 (삽입 실패)' });
                }
                db.run(`COMMIT`, (err) => {
                    if (err) {
                        return res.status(500).json({ success: false, message: '트랜잭션 커밋 실패' });
                    }
                    console.log(`Saved ${insertCount} items directly for role ${roleId}.`);
                    res.json({ success: true, message: '메뉴 구성이 성공적으로 저장되었습니다.' });
                });
            });
        });
    });
});

// 9. 서버 포트 열기
app.listen(port, () => {
    console.log(`🚀 ERP 백엔드 서버가 http://localhost:${port} 에서 실행 중입니다.`);
});
