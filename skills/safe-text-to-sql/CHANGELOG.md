# Changelog — `safe-text-to-sql` Skill

Mọi thay đổi đối với skill này đều tuân theo [Semantic Versioning](https://semver.org/) và bắt buộc đi qua Pull Request review kèm kết quả đánh giá trigger & safety.

- **Owner:** `Thinhtran42`
- **Deprecation Policy:** Khi nâng major version hoặc ngừng hỗ trợ một hành vi cũ, thông báo trước tối thiểu **30 ngày** tại file này và giữ tương thích ngược trong suốt thời gian chuyển tiếp.

## [1.0.0] — 2026-12-31
### Added
- Khởi tạo cấu trúc Agent Skill chuẩn (`skills/safe-text-to-sql/SKILL.md`) với tên trùng tên thư mục.
- Thiết kế mô tả trigger rõ ràng 3 phần: *làm gì*, *dùng khi nào*, và *không dùng khi nào* (im lặng với câu hỏi lý thuyết SQL, DDL/migration, code app không liên quan).
- Bổ sung quy trình 5 bước có 2 điểm ra quyết định (Decision Gates) và vòng tự sửa lỗi giới hạn tối đa **3 lượt** (`max_attempts = 3`).
- Tách thao tác kiểm tra bảo mật nhạy cảm ra script cố định `scripts/validate_and_guard.py` (0 thư viện ngoài, đã review) và tài liệu phân quyền `references/permissions_matrix.md`.
- Đạt **100% Trigger Precision & Recall** trên bộ 24 prompt có nhãn và cải thiện rõ rệt so với baseline không dùng skill.
