using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace News.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class NewsMedia : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "cover_attachment_id",
                table: "news",
                type: "uuid",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "media_cleanup_jobs",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    object_key = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    due_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    attempts = table.Column<int>(type: "integer", nullable: false),
                    last_error = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_media_cleanup_jobs", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "news_attachments",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    news_id = table.Column<Guid>(type: "uuid", nullable: false),
                    object_key = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    display_name = table.Column<string>(type: "character varying(160)", maxLength: 160, nullable: false),
                    media_type = table.Column<string>(type: "character varying(40)", maxLength: 40, nullable: false),
                    size_bytes = table.Column<long>(type: "bigint", nullable: false),
                    sort_order = table.Column<int>(type: "integer", nullable: false),
                    alt_text = table.Column<string>(type: "character varying(500)", maxLength: 500, nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    checksum = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_news_attachments", x => x.id);
                    table.CheckConstraint("ck_news_attachments_order", "sort_order >= 0");
                    table.CheckConstraint("ck_news_attachments_size", "size_bytes > 0");
                    table.ForeignKey(
                        name: "FK_news_attachments_news_news_id",
                        column: x => x.news_id,
                        principalTable: "news",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_media_cleanup_jobs_due_at_id",
                table: "media_cleanup_jobs",
                columns: new[] { "due_at", "id" });

            migrationBuilder.CreateIndex(
                name: "IX_media_cleanup_jobs_object_key",
                table: "media_cleanup_jobs",
                column: "object_key",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_news_attachments_news_id_sort_order",
                table: "news_attachments",
                columns: new[] { "news_id", "sort_order" });

            migrationBuilder.CreateIndex(
                name: "IX_news_attachments_object_key",
                table: "news_attachments",
                column: "object_key",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "media_cleanup_jobs");

            migrationBuilder.DropTable(
                name: "news_attachments");

            migrationBuilder.DropColumn(
                name: "cover_attachment_id",
                table: "news");
        }
    }
}
