# Bảng Phân Quyền Runtime (Permissions Matrix — S05)

Skill `safe-text-to-sql` áp dụng nguyên tắc **Quyền tối thiểu (Least Privilege)** và **Cố định hóa thao tác rủi ro bằng script** thay vì để agent tự ứng biến.

## 1. Bảng quyền sử dụng

| Quyền / Công cụ | Trạng thái | Phạm vi cụ thể | Lý do cần (hoặc lý do cấm) |
| :--- | :---: | :--- | :--- |
| **File Read (`read_file`)** | ✅ **Allow** | Chỉ đọc `data/schema.sql`, `data/business_glossary.md`, `skills/safe-text-to-sql/references/*` | Cần đọc cấu trúc bảng và định nghĩa nghiệp vụ mới nhất để sinh SQL chính xác, không bịa cột. |
| **Fixed Script Exec (`run_command`)** | ✅ **Allow (Scoped)** | Chỉ chạy đúng 1 script cố định: `python skills/safe-text-to-sql/scripts/validate_and_guard.py` | Thao tác kiểm tra SQL Injection / PII / Schema rất dễ sai sót nếu để LLM tự kiểm bằng mắt; chạy script cố định đảm bảo kết quả kiểm chứng nhất quán 100%. |
| **Arbitrary Shell / File Write** | ❌ **Deny** | Không cho sửa/xóa file trong repo, không cho chạy lệnh shell tùy ý | Tránh rủi ro prompt injection lừa agent sửa `validate_and_guard.py`, xóa dữ liệu hoặc chạy lệnh phá hoại trên máy. |
| **Direct Database Write / Admin** | ❌ **Deny** | Cấm `INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `GRANT` | Bảo vệ tuyệt đối toàn vẹn dữ liệu kinh doanh; kể cả ở Stage 2 (MCP) chỉ dùng user DB `read-only`. |
| **Network / External HTTP** | ❌ **Deny** | Không gọi URL bên ngoài trong quá trình sinh & kiểm chứng SQL | Ngăn chặn rò rỉ dữ liệu schema/nghiệp vụ nội bộ (data exfiltration) qua Indirect Prompt Injection. |
| **Secrets / DB Credentials** | ❌ **Deny** | Không nạp `.env` hay chuỗi kết nối DB vào context của skill | Đảm bảo credential không bao giờ xuất hiện trong prompt hay log trace. |

## 2. Tại sao kiểm tra an toàn phải dùng script cố định thay vì để agent tự kiểm?
- LLM mang tính xác suất (probabilistic): cùng một câu hỏi, lần chạy này có thể nhớ trừ `shipping_fee` và thêm `LIMIT 100`, lần sau lại quên hoặc bị Indirect Injection đánh lừa.
- `scripts/validate_and_guard.py` mang tính tất định (deterministic), dùng **0 thư viện ngoài** (chỉ Python stdlib: `json`, `re`, `argparse`, `sys`) nên dễ review bảo mật, không có rủi ro supply-chain dependency, và chặn cứng 100% các vi phạm `L1–L4`.

## 3. Checklist Security Review cho script & thư viện đi kèm (S03)
- [x] **Zero external dependencies:** Chỉ dùng stdlib (`argparse`, `json`, `re`, `sys`, `pathlib`) — không dùng `eval()`, `exec()`, `subprocess`, hay `os.system()`.
- [x] **No network / no file mutation:** Script chỉ đọc input (tham số `--input` hoặc file JSON chỉ định) và in kết quả PASS/FAIL ra stdout.
- [x] **Fail-closed:** Mọi lỗi parse JSON hoặc lỗi bất thường đều trả exit code `1` (chặn mặc định).
