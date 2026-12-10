using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AcademicDirectory.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class LessonGradebook : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "AssessmentKind",
                table: "Grades",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LessonId",
                table: "Grades",
                type: "text",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_Grades_LessonId_OfferingId_StudentProfileId_AssessmentKind",
                table: "Grades",
                columns: new[] { "LessonId", "OfferingId", "StudentProfileId", "AssessmentKind" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Grades_LessonId_OfferingId_StudentProfileId_AssessmentKind",
                table: "Grades");

            migrationBuilder.DropColumn(
                name: "AssessmentKind",
                table: "Grades");

            migrationBuilder.DropColumn(
                name: "LessonId",
                table: "Grades");
        }
    }
}
