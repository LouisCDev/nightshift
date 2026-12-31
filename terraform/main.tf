# Demonstration service: EC2 launch type on a cluster with no instances, so it never runs and never bills
resource "aws_ecs_cluster" "demo" {
  name = "${var.name}-demo"
}

resource "aws_ecs_task_definition" "demo" {
  family                   = "${var.name}-demo"
  requires_compatibilities = ["EC2"]
  container_definitions    = jsonencode([{ name = "app", image = "public.ecr.aws/docker/library/busybox:stable", memory = 64, essential = true }])
}

resource "aws_ecs_service" "demo" {
  name            = "${var.name}-demo"
  cluster         = aws_ecs_cluster.demo.id
  task_definition = aws_ecs_task_definition.demo.arn
  desired_count   = 2
  launch_type     = "EC2"
  tags            = { nightshift = "true" }

  lifecycle {
    ignore_changes = [desired_count, tags, tags_all]
  }
}

resource "aws_cloudwatch_log_group" "logs" {
  name              = "/aws/lambda/${var.name}"
  retention_in_days = 14
}

resource "aws_iam_role" "lambda" {
  name               = var.name
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy" "lambda" {
  name = "shift"
  role = aws_iam_role.lambda.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["ecs:ListClusters", "ecs:ListServices", "ecs:DescribeServices"], Resource = "*" },
      {
        Effect    = "Allow"
        Action    = ["ecs:UpdateService", "ecs:TagResource"]
        Resource  = "*"
        Condition = { StringEquals = { "aws:ResourceTag/nightshift" = "true" } }
      },
      { Effect = "Allow", Action = ["logs:CreateLogStream", "logs:PutLogEvents"], Resource = "${aws_cloudwatch_log_group.logs.arn}:*" },
    ]
  })
}

resource "aws_lambda_function" "shift" {
  function_name    = var.name
  role             = aws_iam_role.lambda.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "handler.handler"
  timeout          = 120
  filename         = data.archive_file.code.output_path
  source_code_hash = data.archive_file.code.output_base64sha256
  depends_on       = [aws_cloudwatch_log_group.logs]
}

resource "aws_iam_role" "scheduler" {
  name = "${var.name}-scheduler"
  assume_role_policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "sts:AssumeRole", Principal = { Service = "scheduler.amazonaws.com" } }]
  })
}

resource "aws_iam_role_policy" "scheduler" {
  name = "invoke"
  role = aws_iam_role.scheduler.id
  policy = jsonencode({
    Version   = "2012-10-17"
    Statement = [{ Effect = "Allow", Action = "lambda:InvokeFunction", Resource = aws_lambda_function.shift.arn }]
  })
}

resource "aws_scheduler_schedule" "shift" {
  for_each                     = { park = "cron(0 19 ? * MON-FRI *)", wake = "cron(0 7 ? * MON-FRI *)" }
  name                         = "${var.name}-${each.key}"
  schedule_expression          = each.value
  schedule_expression_timezone = "America/New_York"
  flexible_time_window { mode = "OFF" }
  target {
    arn      = aws_lambda_function.shift.arn
    role_arn = aws_iam_role.scheduler.arn
    input    = jsonencode({ action = each.key })
  }
}

locals {
  github_statements = [{ Effect = "Allow", Action = ["lambda:UpdateFunctionCode", "lambda:GetFunctionConfiguration"], Resource = aws_lambda_function.shift.arn }]
}
